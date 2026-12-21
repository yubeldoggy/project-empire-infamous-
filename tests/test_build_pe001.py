import io
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from tools import build_pe001 as pe


class NativePlan(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.log = io.StringIO()
        output = patch('sys.stdout', new_callable=io.StringIO)
        output.start()
        self.addCleanup(output.stop)

    def test_invalid_archive_stops_before_tools(self):
        (self.folder / 'docs').mkdir()
        (self.folder / 'docs/source-lock.json').write_text(
            '[{"file":"ps3recomp-master.zip","sha256":"invalid"}]')
        work = self.folder / 'build/pe001'
        work.mkdir(parents=True)
        (work / pe.ARCHIVE).write_bytes(b'invalid')
        with patch.object(pe.subprocess, 'run') as run:
            self.assertEqual(pe.execute(self.folder, self.folder, True, self.log), 1)
            run.assert_not_called()
        self.assertIn('SHA-256 incorrecto', self.log.getvalue())

    def test_reports_all_missing_dependencies(self):
        def probe(args, **kwargs):
            if args[-1] == 'sdl2':
                raise subprocess.CalledProcessError(1, args, stderr='SDL2 missing')
            return subprocess.CompletedProcess(args, 0, stdout='cmake version 3.19.9')
        with patch.object(pe.shutil, 'which', side_effect=lambda t: None if t == 'c++' else t), \
                patch.object(pe.subprocess, 'run', side_effect=probe):
            errors = pe.dependencies(self.log.write)
        self.assertEqual(len(errors), 3)
        for detail in ('3.20', 'c++', 'SDL2 missing'):
            self.assertIn(detail, str(errors))

    @patch.object(pe, 'verified_source', return_value=b'fixture')
    @patch.object(pe, 'dependencies', return_value=[])
    def test_check_only_never_extracts_or_builds(self, deps, source):
        with patch.object(pe.sys, 'platform', 'linux'), patch.object(pe.subprocess, 'run') as run:
            self.assertEqual(pe.execute(self.folder, self.folder, False, self.log), 0)
            run.assert_not_called()
        deps.assert_called_once()
        self.assertEqual(list(self.folder.iterdir()), [])

    @patch.object(pe, 'verified_source', return_value=b'fixture')
    @patch.object(pe, 'dependencies', return_value=[])
    def test_failed_configuration_stops_build(self, deps, source):
        with patch.object(pe.sys, 'platform', 'linux'), patch.object(pe.zipfile, 'ZipFile'), \
                patch.object(pe, 'limited', side_effect=subprocess.CalledProcessError(1, 'cmake')) as run:
            self.assertEqual(pe.execute(self.folder, self.folder, True, self.log), 1)
            run.assert_called_once()
            self.assertIn('-DPS3RECOMP_ATRAC_LGPL=OFF', run.call_args.args[0])
        self.assertIn('ERROR en configuración', self.log.getvalue())

    def test_only_static_library(self):
        config, build = pe.commands(self.folder)
        self.assertIn('-DPS3RECOMP_BUILD_TESTS=OFF', config)
        self.assertEqual(build[3:], ['--target', 'ps3recomp_runtime', '--parallel', '2'])

    def test_verdict_requires_one_pass_and_no_failure(self):
        success = [b'[smoke] PASS\n']
        self.assertTrue(pe.verdict(0, success))
        for code, lines in [(1, success), (0, []), (0, success*2),
                            (0, [b'[smoke] FAIL: test']+success), (0, [b'[smoke] PASSED'])]:
            self.assertFalse(pe.verdict(code, lines))

    def test_missing_or_truncated_smoke(self):
        with self.assertRaisesRegex(ValueError, 'Artefacto'):
            pe.check_smoke(self.folder)
        out = self.folder / 'native'
        (out / 'smoke').mkdir(parents=True)
        for name in (pe.SMOKE, 'smoke/ppu_hle_nids.cpp', 'smoke/ppu_recomp.h', 'smoke/smoke.elf'):
            (out / name).write_bytes(b'x')
        with self.assertRaisesRegex(ValueError, 'ELF64'):
            pe.check_smoke(self.folder)

    @patch.object(pe, 'verified_source', return_value=b'fixture')
    @patch.object(pe, 'dependencies', return_value=[])
    def test_build_and_boot_are_separate(self, deps, source):
        out = self.folder / 'native'
        out.mkdir()
        (out / 'libps3recomp_runtime.a').write_bytes(b'fixture')
        with patch.object(pe.sys, 'platform', 'linux'), patch.object(pe.zipfile, 'ZipFile'), \
                patch.object(pe, 'check_smoke', return_value=['fixture']), \
                patch.object(pe, 'limited', return_value=0) as run:
            self.assertEqual(pe.execute(self.folder,self.folder,False,self.log,smoke=True),0)
            self.assertEqual(run.call_count,3)
            self.assertIn(pe.SMOKE,run.call_args.args[0])
            run.side_effect = [0,0,0,subprocess.TimeoutExpired('fixture',60)]
            self.assertEqual(pe.execute(self.folder,self.folder,False,self.log,boot=True),124)
            self.assertIn('Tiempo agotado en arranque',self.log.getvalue())
