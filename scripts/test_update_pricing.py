"""Tests for update_pricing.py: python3 -m unittest scripts/test_update_pricing.py

The end-to-end cases use the cached price files in ~/.cache/aks-pricing
(run update_pricing.py once online first); they are skipped otherwise.
"""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import update_pricing as up  # noqa: E402

HAVE_CACHE = all(os.path.exists(os.path.join(up.CACHE_DIR, f)) for f, _ in up.OFFERS.values())
FX = ["--usd-jpy", "160", "--fx-asof", "2026-11-30", "--fx-source", "test"]


class PickOne(unittest.TestCase):
    def test_exactly_one(self):
        self.assertEqual(up.pick_one([(0.5, "A")], "x"), 0.5)

    def test_missing_fails(self):
        with self.assertRaisesRegex(up.ExtractError, "no SKU matched"):
            up.pick_one([], "x")

    def test_duplicate_fails(self):
        with self.assertRaisesRegex(up.ExtractError, "2 SKUs matched"):
            up.pick_one([(0.5, "A"), (0.5, "B")], "x")

    def test_non_positive_fails(self):
        with self.assertRaisesRegex(up.ExtractError, "not positive"):
            up.pick_one([(0.0, "A")], "x")

    def test_big_changes(self):
        old = {"a": 1.0, "b": {"c": 2.0}}
        new = {"a": 1.1, "b": {"c": 3.0}, "d": 1.0}
        lines = up.big_changes(old, new)
        self.assertEqual(len(lines), 2)  # b.c (+50%) and d (new); a (+10%) is fine
        self.assertTrue(any("b.c" in l for l in lines))


@unittest.skipUnless(HAVE_CACHE, "price cache not present")
class EndToEnd(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory(dir=os.path.expanduser("~/.cache"))
        self.out = os.path.join(self.dir.name, "pricing.json")

    def tearDown(self):
        self.dir.cleanup()

    def test_ok_writes(self):
        self.assertEqual(up.main(["--offline", "--out", self.out, *FX]), 0)
        data = json.load(open(self.out))
        self.assertEqual(len(data["rates"]["ec2Hour"]), len(up.EC2_TYPES))
        self.assertEqual(data["rates"]["albHour"], 0.0243)

    def test_duplicate_sku_does_not_write(self):
        dup = lambda doc: {"publicIpv4Hour": up.pick_one([(0.005, "A"), (0.005, "B")], "IPv4")}
        with mock.patch.object(up, "extract_vpc", dup):
            self.assertEqual(up.main(["--offline", "--out", self.out, *FX]), 2)
        self.assertFalse(os.path.exists(self.out))

    def test_missing_sku_does_not_write(self):
        with mock.patch.object(up, "EC2_TYPES", up.EC2_TYPES + ["z9.nonexistent"]):
            self.assertEqual(up.main(["--offline", "--out", self.out, *FX]), 2)
        self.assertFalse(os.path.exists(self.out))

    def test_big_change_needs_accept(self):
        self.assertEqual(up.main(["--offline", "--out", self.out, *FX]), 0)
        data = json.load(open(self.out))
        data["rates"]["albHour"] = 0.01  # pretend last month was much cheaper
        json.dump(data, open(self.out, "w"))
        before = open(self.out).read()
        self.assertEqual(up.main(["--offline", "--out", self.out]), 3)
        self.assertEqual(open(self.out).read(), before)
        self.assertEqual(up.main(["--offline", "--out", self.out, "--accept-changes"]), 0)
        self.assertEqual(json.load(open(self.out))["rates"]["albHour"], 0.0243)


if __name__ == "__main__":
    unittest.main()
