#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
import_stores.py — 將本機 CSV 匯入 Supabase（brands + stores），每批 1,000 筆 upsert。

用法：
    pip install -r requirements.txt
    export SUPABASE_URL=https://xxxx.supabase.co
    export SUPABASE_SERVICE_ROLE_KEY=eyJ...        # ⚠️ 僅限本機使用，切勿放進前端或 Git
    python import_stores.py stores.csv
    python import_stores.py stores.csv --dry-run   # 只驗證不寫入
    python import_stores.py stores.csv --batch 500

CSV 欄位（第一列為標題，UTF-8 / UTF-8 BOM 皆可）：
    external_id   必填，分店唯一 ID（重複匯入時以此 upsert）
    brand_name    必填，品牌名稱（brands.name，以此 upsert）
    name          必填，分店名稱
    city          必填，城市（東京、大阪…）
    lat, lng      必填，WGS84 經緯度
    area, address, opening_hours, open_time, close_time, is_24h, phone   選填
    brand_name_ja, brand_name_en, category, refund_method, fee_type, fee_note,
    website, logo_url, coupon_json                                       選填（品牌層級）

    · open_time / close_time 格式 HH:MM（JST），若留空會嘗試從 opening_hours「10:00-22:00」解析
    · is_24h：1 / true / yes / 是 / 24h
    · coupon_json：JSON 物件字串，例如 {"title":"滿萬折5%","discount":"5% OFF","code":"ABC","expires":"2027-03-31"}
    · 同一品牌在多列出現時，以「最後一個非空值」為準
"""
from __future__ import print_function

import argparse
import csv
import json
import os
import re
import sys
import time
from typing import Dict, List, Optional

try:
    import requests
except ImportError:  # pragma: no cover
    sys.exit("請先安裝相依套件：pip install -r requirements.txt")

BATCH_DEFAULT = 1000
CATEGORIES = {"drugstore", "electronics", "department", "variety", "fashion",
              "character", "supermarket", "outlet", "other"}
FEE_TYPES = {"free", "fee", "unknown"}
REFUND_METHODS = {"register", "counter", "refund_agent", "airport"}
REFUND_PROVIDERS = {"global_blue", "j_taxrefund", "jprefund", "pie_vat", "other"}
TRUE_SET = {"1", "true", "t", "yes", "y", "是", "24h", "24"}
TIME_RE = re.compile(r"^\s*(\d{1,2}):(\d{2})")
RANGE_RE = re.compile(r"(\d{1,2}:\d{2})\s*[-~〜～–]\s*(\d{1,2}:\d{2})")

BRAND_FIELDS = {
    "brand_name_ja": "name_ja", "brand_name_en": "name_en", "category": "category",
    "refund_method": "refund_method", "refund_provider": "refund_provider",
    "fee_type": "fee_type", "fee_note": "fee_note",
    "website": "website", "logo_url": "logo_url",
}


def load_dotenv(path=".env"):
    """極簡 .env 讀取（不覆蓋既有環境變數）。"""
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def norm_time(v):
    # type: (Optional[str]) -> Optional[str]
    if not v:
        return None
    m = TIME_RE.match(v)
    if not m:
        return None
    h, mi = int(m.group(1)), int(m.group(2))
    if h == 24:
        h = 0
    if not (0 <= h <= 23 and 0 <= mi <= 59):
        return None
    return "%02d:%02d" % (h, mi)


def clean(v):
    if v is None:
        return None
    v = str(v).strip()
    return v or None


class Supabase(object):
    def __init__(self, url, key):
        self.base = url.rstrip("/") + "/rest/v1"
        self.s = requests.Session()
        self.s.headers.update({
            "apikey": key,
            "Authorization": "Bearer " + key,
            "Content-Type": "application/json",
        })

    def upsert(self, table, rows, on_conflict, returning="minimal", retries=4):
        url = "%s/%s?on_conflict=%s" % (self.base, table, on_conflict)
        if returning == "representation":
            url += "&select=id,name"
        headers = {"Prefer": "resolution=merge-duplicates,return=%s" % returning}
        for attempt in range(retries):
            r = self.s.post(url, data=json.dumps(rows, ensure_ascii=False).encode("utf-8"),
                            headers=headers, timeout=120)
            if r.status_code < 300:
                return r.json() if returning == "representation" else None
            if r.status_code in (408, 429, 500, 502, 503, 504) and attempt < retries - 1:
                wait = 2 ** attempt
                print("  ⚠️ %s %s，%d 秒後重試…" % (table, r.status_code, wait))
                time.sleep(wait)
                continue
            raise RuntimeError("%s upsert 失敗 %s：%s" % (table, r.status_code, r.text[:800]))

    def select_brands(self, names):
        out = {}
        names = list(names)
        for i in range(0, len(names), 100):
            chunk = names[i:i + 100]
            quoted = ",".join('"%s"' % n.replace('"', '\\"') for n in chunk)
            r = self.s.get("%s/brands" % self.base, params={"select": "id,name", "name": "in.(%s)" % quoted}, timeout=60)
            r.raise_for_status()
            for row in r.json():
                out[row["name"]] = row["id"]
        return out


def read_csv(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        required = {"external_id", "brand_name", "name", "city", "lat", "lng"}
        missing = required - set(h.strip() for h in (reader.fieldnames or []))
        if missing:
            sys.exit("CSV 缺少必要欄位：%s" % ", ".join(sorted(missing)))
        for i, row in enumerate(reader, start=2):
            yield i, {k.strip(): (v if v is None else v.strip()) for k, v in row.items() if k}


DEFAULT_BRAND = "其他品牌"


def parse(path):
    brands = {}   # type: Dict[str, dict]
    stores = {}   # type: Dict[str, dict]
    errors = []   # type: List[str]
    skipped_closed = 0
    defaulted_brand = 0

    for line, row in read_csv(path):
        status = (clean(row.get("store_status")) or "").upper()
        if status == "CLOSED":
            skipped_closed += 1
            continue
        ext = clean(row.get("external_id"))
        brand = clean(row.get("brand_name"))
        if not brand:
            brand = DEFAULT_BRAND
            defaulted_brand += 1
        name = clean(row.get("name"))
        city = clean(row.get("city"))
        if not (ext and brand and name and city):
            errors.append("第 %d 列：external_id / name / city 不可空白" % line)
            continue
        try:
            lat, lng = float(row.get("lat")), float(row.get("lng"))
        except (TypeError, ValueError):
            errors.append("第 %d 列：lat/lng 不是數字" % line)
            continue
        if not (20 <= lat <= 46.5 and 122 <= lng <= 154):
            errors.append("第 %d 列：座標 (%s, %s) 不在日本範圍，可能經緯度顛倒" % (line, lat, lng))
            continue

        # ---- 品牌 ----
        b = brands.setdefault(brand, {"name": brand})
        for src, dst in BRAND_FIELDS.items():
            v = clean(row.get(src))
            if v:
                b[dst] = v
        cj = clean(row.get("coupon_json"))
        if cj:
            try:
                coupon = json.loads(cj)
                if not isinstance(coupon, dict):
                    raise ValueError("not an object")
                b["coupon"] = coupon
            except ValueError as e:
                errors.append("第 %d 列：coupon_json 不是合法 JSON 物件（%s）" % (line, e))

        # ---- 分店 ----
        hours = clean(row.get("opening_hours"))
        is24 = (clean(row.get("is_24h")) or "").lower() in TRUE_SET or bool(
            hours and "24" in hours and any(t in hours.lower() for t in ("時間", "小時", "小时", "hour")))
        ot, ct = norm_time(row.get("open_time")), norm_time(row.get("close_time"))
        if hours and not (ot and ct):
            m = RANGE_RE.search(hours)
            if m:
                ot, ct = norm_time(m.group(1)), norm_time(m.group(2))
        if ext in stores:
            errors.append("第 %d 列：external_id %s 重複，以後者為準" % (line, ext))
        raw_tax_free = clean(row.get("is_tax_free"))
        is_tax_free = bool(raw_tax_free and raw_tax_free.lower() in TRUE_SET)
        raw_provider = clean(row.get("refund_provider"))
        store_provider = raw_provider if raw_provider in REFUND_PROVIDERS else None
        stores[ext] = {
            "external_id": ext, "_brand": brand, "name": name, "city": city,
            "area": clean(row.get("area")), "address": clean(row.get("address")),
            "opening_hours": hours, "open_time": None if is24 else ot, "close_time": None if is24 else ct,
            "is_24h": is24, "is_tax_free": is_tax_free,
            "refund_provider": store_provider,
            "google_maps_url": clean(row.get("google_maps_url")),
            "google_place_id": clean(row.get("google_place_id")),
            "phone": clean(row.get("phone")),
            "lat": round(lat, 7), "lng": round(lng, 7),
        }

    # 品牌欄位值檢查 & 預設值
    for b in brands.values():
        if b.get("category") not in CATEGORIES:
            b["category"] = "other" if b.get("category") is None else b["category"].lower()
            if b["category"] not in CATEGORIES:
                errors.append("品牌 %s：未知分類 %s，改為 other" % (b["name"], b["category"]))
                b["category"] = "other"
        if b.get("fee_type") not in FEE_TYPES:
            b["fee_type"] = "unknown"
        if b.get("refund_method") not in REFUND_METHODS:
            b["refund_method"] = "counter"
        if b.get("refund_provider") not in REFUND_PROVIDERS:
            b["refund_provider"] = "other"
    return brands, list(stores.values()), errors, skipped_closed, defaulted_brand


def main():
    load_dotenv()
    ap = argparse.ArgumentParser(description="匯入 CSV 至 Supabase stores 表")
    ap.add_argument("csv", help="CSV 檔案路徑")
    ap.add_argument("--batch", type=int, default=BATCH_DEFAULT, help="每批筆數（預設 1000）")
    ap.add_argument("--dry-run", action="store_true", help="只解析與驗證，不寫入")
    args = ap.parse_args()

    t0 = time.time()
    brands, stores, errors, skipped_closed, defaulted_brand = parse(args.csv)
    print("📄 解析完成：品牌 %d 個、分店 %d 筆（略過已結業 %d 筆、空白品牌歸入「%s」%d 筆）、警告 %d 則" % (
        len(brands), len(stores), skipped_closed, DEFAULT_BRAND, defaulted_brand, len(errors)))
    for e in errors[:30]:
        print("  · " + e)
    if len(errors) > 30:
        print("  …其餘 %d 則省略" % (len(errors) - 30))
    if args.dry_run:
        print("✅ dry-run 結束（未寫入）")
        return

    url, key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not (url and key):
        sys.exit("請設定環境變數 SUPABASE_URL 與 SUPABASE_SERVICE_ROLE_KEY（可寫在 .env）")
    sb = Supabase(url, key)

    # 1) 品牌 upsert — 依「欄位組合」分組送出，CSV 未提供的欄位不會覆蓋資料庫既有值
    groups = {}
    for b in brands.values():
        groups.setdefault(tuple(sorted(b.keys())), []).append(b)
    brand_ids = {}
    for group in groups.values():
        for i in range(0, len(group), args.batch):
            res = sb.upsert("brands", group[i:i + args.batch], "name", returning="representation")
            for r in res or []:
                brand_ids[r["name"]] = r["id"]
    missing = set(brands) - set(brand_ids)
    if missing:
        brand_ids.update(sb.select_brands(missing))
    print("🏷️  品牌 upsert 完成：%d 個" % len(brand_ids))

    # 2) 分店 upsert（每批 1,000 筆）
    rows = []
    for s in stores:
        bid = brand_ids.get(s["_brand"])
        if bid is None:
            print("  ⚠️ 找不到品牌 id：%s（略過 %s）" % (s["_brand"], s["external_id"]))
            continue
        r = dict(s)
        r.pop("_brand")
        r["brand_id"] = bid
        rows.append(r)

    total = len(rows)
    for i in range(0, total, args.batch):
        batch = rows[i:i + args.batch]
        sb.upsert("stores", batch, "external_id")
        done = min(i + args.batch, total)
        print("  ↳ stores %6d / %d（%.0f%%）" % (done, total, done * 100.0 / max(total, 1)))

    print("✅ 匯入完成：%d 筆，耗時 %.1f 秒" % (total, time.time() - t0))


if __name__ == "__main__":
    main()
