#!/usr/bin/env python3
"""Fetch AWS public on-demand prices (Tokyo) for the aws-cost-sim demo.

Source: AWS Price List Bulk API (no authentication required)
  https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/<offer>/current/ap-northeast-1/

Output: src/demos/aws-cost-sim/pricing.ap-northeast-1.json (generated; do not edit by hand)

Run manually (monthly, or when AWS announces price changes). It is NOT part of
scripts/deploy.sh: the EC2 file is ~300 MB and price moves should be reviewed
by a person before publishing.

Usage:
  python3 scripts/update_pricing.py \
      --usd-jpy 160 --fx-asof 2026-11-30 \
      --fx-source "三菱UFJリサーチ＆コンサルティング 外国為替相場（TTM）" \
      --fx-detail "2026-11-30 公表 USD TTS 160.52 / TTB 158.52 → TTM 159.52、1円単位に丸め"

  --offline          Use files already in the cache dir (no download).
  --accept-changes   Write even if some rates moved by 20% or more (after you
                     reviewed the printed list).
  --dry-run          Extract and validate, print, but do not write the JSON.

Safety rules (any violation aborts without writing):
  * every required price must match exactly one SKU
  * every price must be > 0
  * rates that moved >= 20% vs the previous JSON need --accept-changes
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import os
import sys
import urllib.request

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
OUT_PATH = os.path.join(ROOT, "src", "demos", "aws-cost-sim", "pricing.ap-northeast-1.json")
CACHE_DIR = os.path.expanduser("~/.cache/aks-pricing")  # never /tmp (512 MB tmpfs on this VM)
BASE = "https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws"
REGION = "ap-northeast-1"
LOCATION = "Asia Pacific (Tokyo)"

OFFERS = {
    # offer code: (cache file name, url suffix)
    "AmazonEC2": ("ec2.csv", "index.csv"),
    "AmazonRDS": ("rds.json", "index.json"),
    "AWSELB": ("elb.json", "index.json"),
    "AmazonVPC": ("vpc.json", "index.json"),
    "AWSDataTransfer": ("dt.json", "index.json"),
}

EC2_TYPES = ["t3.micro", "t3.small", "t3.medium", "t3.large", "t4g.micro", "t4g.small", "m7i.large"]
RDS_CLASSES = ["db.t4g.micro", "db.t4g.small", "db.t4g.medium", "db.m7g.large"]
RDS_ENGINE = "MySQL"
DATA_TRANSFER_FREE_GB = 100  # global free tier for internet egress (documented constant)
CHANGE_THRESHOLD = 0.20


class ExtractError(Exception):
    pass


def offer_url(offer: str) -> str:
    return f"{BASE}/{offer}/current/{REGION}/{OFFERS[offer][1]}"


def download(offer: str, offline: bool) -> str:
    os.makedirs(CACHE_DIR, exist_ok=True)
    path = os.path.join(CACHE_DIR, OFFERS[offer][0])
    if offline:
        if not os.path.exists(path):
            raise ExtractError(f"--offline but {path} is missing")
        return path
    url = offer_url(offer)
    tmp = path + ".part"
    print(f"download {url}", file=sys.stderr)
    with urllib.request.urlopen(url, timeout=120) as r, open(tmp, "wb") as f:
        while True:
            chunk = r.read(1 << 20)
            if not chunk:
                break
            f.write(chunk)
    os.replace(tmp, path)
    return path


def pick_one(matches: list[tuple[float, str]], label: str) -> float:
    """Exactly one SKU must match. Returns its positive price."""
    if len(matches) == 0:
        raise ExtractError(f"{label}: no SKU matched")
    if len(matches) > 1:
        skus = ", ".join(s for _, s in matches)
        raise ExtractError(f"{label}: {len(matches)} SKUs matched (expected 1): {skus}")
    price, _sku = matches[0]
    if not price > 0:
        raise ExtractError(f"{label}: price is not positive ({price})")
    return price


# ---------------------------------------------------------------- EC2 (CSV, streamed)

def extract_ec2(path: str) -> tuple[dict, str]:
    """Stream the ~300 MB CSV line by line (the JSON version does not fit in memory)."""
    want_inst = {t: [] for t in EC2_TYPES}
    gp3, nat_h, nat_b = [], [], []
    publication = ""
    with open(path, newline="", encoding="utf-8") as f:
        for _ in range(5):  # metadata lines
            line = next(f)
            if line.startswith('"Publication Date"'):
                publication = line.strip().split(",")[1].strip('"')
        for row in csv.DictReader(f):
            if row["TermType"] != "OnDemand":
                continue
            fam = row["Product Family"]
            ut = row["usageType"]
            sku = row["SKU"]
            if fam == "Compute Instance":
                it = row["Instance Type"]
                if (
                    it in want_inst
                    and row["Location"] == LOCATION
                    and row["Tenancy"] == "Shared"
                    and row["Operating System"] == "Linux"
                    and row["Pre Installed S/W"] == "NA"
                    and row["License Model"] == "No License required"
                    and row["CapacityStatus"] == "Used"
                    and row.get("MarketOption", "") in ("OnDemand", "")
                ):
                    want_inst[it].append((float(row["PricePerUnit"]), sku))
            elif fam == "Storage":
                if row["Volume API Name"] == "gp3" and ut == "APN1-EBS:VolumeUsage.gp3":
                    gp3.append((float(row["PricePerUnit"]), sku))
            elif ut == "APN1-NatGateway-Hours":
                nat_h.append((float(row["PricePerUnit"]), sku))
            elif ut == "APN1-NatGateway-Bytes":
                nat_b.append((float(row["PricePerUnit"]), sku))
    out = {
        "ec2Hour": {t: pick_one(want_inst[t], f"EC2 {t}") for t in EC2_TYPES},
        "ebsGp3GbMonth": pick_one(gp3, "EBS gp3"),
        "natHour": pick_one(nat_h, "NAT Gateway hour"),
        "natGb": pick_one(nat_b, "NAT Gateway data processed"),
    }
    return out, publication


# ---------------------------------------------------------------- JSON offers

def iter_ondemand(doc: dict):
    """Yield (sku, product, priceDimension) for OnDemand terms."""
    od = doc["terms"].get("OnDemand", {})
    for sku, prod in doc["products"].items():
        for term in od.get(sku, {}).values():
            for pd in term["priceDimensions"].values():
                yield sku, prod, pd


def usd(pd: dict) -> float:
    return float(pd["pricePerUnit"]["USD"])


def extract_rds(doc: dict) -> dict:
    inst = {(c, d): [] for c in RDS_CLASSES for d in ("single", "multi")}
    stor = {"single": [], "multi": []}
    for sku, prod, pd in iter_ondemand(doc):
        a = prod["attributes"]
        if a.get("location") != LOCATION:
            continue
        ut = a.get("usagetype", "")
        if a.get("databaseEngine") == RDS_ENGINE and a.get("instanceType") in RDS_CLASSES:
            c = a["instanceType"]
            # exact usage types drop the "unused capacity reservation" rows (APN1-UnusedBox:*)
            if ut == f"APN1-InstanceUsage:{c}" and a.get("deploymentOption") == "Single-AZ":
                inst[(c, "single")].append((usd(pd), sku))
            elif ut == f"APN1-Multi-AZUsage:{c}" and a.get("deploymentOption") == "Multi-AZ":
                inst[(c, "multi")].append((usd(pd), sku))
        elif (
            prod.get("productFamily") == "Database Storage"
            and a.get("databaseEngine") == RDS_ENGINE
            and a.get("volumeType") == "General Purpose-GP3"
        ):
            if ut == "APN1-RDS:GP3-Storage" and a.get("deploymentOption") == "Single-AZ":
                stor["single"].append((usd(pd), sku))
            elif ut == "APN1-RDS:Multi-AZ-GP3-Storage" and a.get("deploymentOption") == "Multi-AZ":
                stor["multi"].append((usd(pd), sku))
    return {
        "rdsHour": {
            c: {d: pick_one(inst[(c, d)], f"RDS {RDS_ENGINE} {c} {d}") for d in ("single", "multi")}
            for c in RDS_CLASSES
        },
        "rdsGp3GbMonth": {d: pick_one(stor[d], f"RDS gp3 storage {d}") for d in ("single", "multi")},
    }


def extract_elb(doc: dict) -> dict:
    hour, lcu = [], []
    for sku, prod, pd in iter_ondemand(doc):
        a = prod["attributes"]
        if a.get("location") != LOCATION or prod.get("productFamily") != "Load Balancer-Application":
            continue
        ut = a.get("usagetype")
        if ut == "APN1-LoadBalancerUsage":
            hour.append((usd(pd), sku))
        elif ut == "APN1-LCUUsage":
            lcu.append((usd(pd), sku))
    return {"albHour": pick_one(hour, "ALB hour"), "albLcuHour": pick_one(lcu, "ALB LCU hour")}


def extract_vpc(doc: dict) -> dict:
    inuse = []
    for sku, prod, pd in iter_ondemand(doc):
        a = prod["attributes"]
        if a.get("usagetype") == "APN1-PublicIPv4:InUseAddress":
            inuse.append((usd(pd), sku))
    return {"publicIpv4Hour": pick_one(inuse, "Public IPv4 in-use")}


def extract_dt(doc: dict) -> dict:
    first = []
    for sku, prod, pd in iter_ondemand(doc):
        a = prod["attributes"]
        if (
            a.get("fromLocation") == LOCATION
            and a.get("toLocation") == "External"
            and a.get("usagetype") == "APN1-DataTransfer-Out-Bytes"
            and a.get("transferType") == "AWS Outbound"
            and pd.get("beginRange") == "0"
        ):
            first.append((usd(pd), sku))
    return {"dataOutGb": pick_one(first, "Data transfer out first tier"), "dataOutFreeGb": DATA_TRANSFER_FREE_GB}


# ---------------------------------------------------------------- diff / write

def flatten(prefix: str, v, out: dict):
    if isinstance(v, dict):
        for k, x in v.items():
            flatten(f"{prefix}.{k}" if prefix else k, x, out)
    elif isinstance(v, (int, float)):
        out[prefix] = float(v)


def big_changes(old_rates: dict, new_rates: dict) -> list[str]:
    a, b = {}, {}
    flatten("", old_rates, a)
    flatten("", new_rates, b)
    lines = []
    for k in sorted(b):
        if k in a and a[k] > 0:
            ratio = (b[k] - a[k]) / a[k]
            if abs(ratio) >= CHANGE_THRESHOLD:
                lines.append(f"  {k}: {a[k]} -> {b[k]} ({ratio:+.0%})")
        elif k not in a:
            lines.append(f"  {k}: (new) {b[k]}")
    return lines


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--offline", action="store_true")
    ap.add_argument("--accept-changes", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--out", default=OUT_PATH)
    ap.add_argument("--usd-jpy", type=float, help="fixed JPY per USD shown on screen")
    ap.add_argument("--fx-asof", help="date of the rate basis (YYYY-MM-DD)")
    ap.add_argument("--fx-source", help="where the rate came from")
    ap.add_argument("--fx-detail", help="how it was rounded / raw values")
    args = ap.parse_args(argv)

    previous = None
    if os.path.exists(args.out):
        with open(args.out, encoding="utf-8") as f:
            previous = json.load(f)

    try:
        paths = {o: download(o, args.offline) for o in OFFERS}
        rates, pubs = {}, {}
        ec2, pubs["AmazonEC2"] = extract_ec2(paths["AmazonEC2"])
        rates.update(ec2)
        for offer, fn in (("AmazonRDS", extract_rds), ("AWSELB", extract_elb),
                          ("AmazonVPC", extract_vpc), ("AWSDataTransfer", extract_dt)):
            with open(paths[offer], encoding="utf-8") as f:
                doc = json.load(f)
            pubs[offer] = doc.get("publicationDate", "")
            rates.update(fn(doc))
    except ExtractError as e:
        print(f"ERROR: {e}\nNothing was written.", file=sys.stderr)
        return 2

    fx = (previous or {}).get("exchangeRate")
    if args.usd_jpy is not None:
        if not (args.fx_asof and args.fx_source):
            print("ERROR: --usd-jpy needs --fx-asof and --fx-source", file=sys.stderr)
            return 2
        fx = {"jpyPerUsd": args.usd_jpy, "asOf": args.fx_asof, "source": args.fx_source,
              "detail": args.fx_detail or ""}
    if not fx:
        print("ERROR: no exchange rate (pass --usd-jpy ... the first time)", file=sys.stderr)
        return 2

    if previous:
        changes = big_changes(previous.get("rates", {}), rates)
        if changes:
            print("Rates that moved by 20% or more (or are new):", file=sys.stderr)
            print("\n".join(changes), file=sys.stderr)
            if not args.accept_changes and not args.dry_run:
                print("Review the list, then rerun with --accept-changes. Nothing was written.", file=sys.stderr)
                return 3

    data_as_of = max(pubs.values())[:10]
    out = {
        "_comment": "Generated by scripts/update_pricing.py. Do not edit by hand.",
        "schemaVersion": 1,
        "region": REGION,
        "currency": "USD",
        "fetchedAt": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "dataAsOf": data_as_of,
        "sources": {o: {"url": offer_url(o), "publicationDate": pubs[o]} for o in OFFERS},
        "filters": {
            "ec2": "OnDemand / Shared / Linux / Pre Installed S/W=NA / No License required / CapacityStatus=Used",
            "rds": f"{RDS_ENGINE}, usagetype APN1-InstanceUsage:<class> / APN1-Multi-AZUsage:<class>",
            "nat": "usageType APN1-NatGateway-Hours / APN1-NatGateway-Bytes (exact)",
        },
        "exchangeRate": fx,
        "rates": rates,
    }
    text = json.dumps(out, ensure_ascii=False, indent=2) + "\n"
    if args.dry_run:
        print(text)
        return 0
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        f.write(text)
    print(f"wrote {args.out} (data as of {data_as_of})", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
