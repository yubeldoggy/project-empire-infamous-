import json
import unittest
from pathlib import Path
from tools.plan_emcc import command, EXPORTS


class TestEmccPlan(unittest.TestCase):
    def test_profiles(self):
        out = Path('build/pe004/fixture.wasm')
        scalar = command('emcc', out, False)
        simd = command('emcc', out, True)
        self.assertIn('-msimd128', simd)
        self.assertEqual(scalar, [x for x in simd if x != '-msimd128'])
        self.assertIn('--no-entry', scalar)
        self.assertEqual(scalar[-1], str(out))
        self.assertFalse(any(x.startswith(('-msse', '-mavx')) for x in simd))

    def test_abi(self):
        args = command('emcc', 'test.wasm', False)
        exports = next(x for x in args if x.startswith('-sEXPORTED_FUNCTIONS='))
        names = json.loads(exports.split('=', 1)[1])
        self.assertEqual(names, ['_empire_' + name for name in EXPORTS])
        self.assertIn('_empire_mem_read', names)
        self.assertIn('_empire_ppu_step', names)
