import unittest
from tools.plan_load import plan
from tools.inspect_elf import inspect
from test_inspect_elf import fixture
from pathlib import Path
from tempfile import TemporaryDirectory

class TestLoadPlan(unittest.TestCase):
    def metadata(self):
        with TemporaryDirectory() as d:
            p=Path(d)/'fixture.elf';p.write_bytes(fixture());return inspect(p)
    def test_plan(self):
        r=plan(self.metadata());self.assertEqual(r['mapped_bytes_estimate'],32);self.assertEqual(r['tls_segments'],1);self.assertTrue(r['regions'][0]['execute']);self.assertFalse(r['regions'][0]['write'])
    def test_budget(self):
        with self.assertRaises(ValueError):plan(self.metadata(),31)
    def test_overlap(self):
        m=self.metadata();m['segments'].append(dict(m['segments'][0]));
        with self.assertRaises(ValueError):plan(m)
    def test_invalid_budget(self):
        with self.assertRaises(ValueError):plan(self.metadata(),0)
