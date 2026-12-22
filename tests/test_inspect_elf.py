import struct
import tempfile
import unittest
from pathlib import Path
from tools.inspect_elf import inspect, HEADER, PROGRAM
from tools.plan_load import plan


class WrapperTests(unittest.TestCase):
    def test_self_declarations_only(self):
        image = bytearray(264)
        struct.pack_into('>4sIHHIQQQQQQ', image, 0, b'SCE\0', 2, 0, 1, 0,
                         len(image), 0, 3, 112, 144, 208)
        HEADER.pack_into(image, 144, b'\x7fELF\x02\x02\x01', 2, 21, 1, 65536,
                         64, 0, 0, 64, 56, 1, 0, 0, 0)
        PROGRAM.pack_into(image, 208, 1, 5, 0, 65536, 0, 512, 512, 4)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'test.bin'
            path.write_bytes(image)
            with self.assertRaises(ValueError):
                inspect(path)
            self.assertFalse(inspect(path, headers=True)['loadable'])
            struct.pack_into('>QQ', image, 16, 263, 1)
            path.write_bytes(image)
            with self.assertRaisesRegex(ValueError, 'table'):
                inspect(path, headers=True)


def synthetic_layout(text_off, data_off, alignment):
    """Independent smoke layout with marker bytes instead of executable code."""
    image = bytearray(data_off + 0x1010)
    HEADER.pack_into(image, 0, b'\x7fELF\x02\x02\x01', 2, 21, 1, 0x20000,
                     HEADER.size, 0, 0, HEADER.size, PROGRAM.size, 3, 0, 0, 0)
    segments = [
        (1, 5, text_off, 0x10000, 0, 0x1000, 0x1000, alignment),
        (1, 6, data_off, 0x20000, 0, 0x1010, 0x3000, alignment),
        (7, 4, data_off + 0x1000, 0x21000, 0, 16, 64, 16),
    ]
    for i, segment in enumerate(segments):
        PROGRAM.pack_into(image, HEADER.size + i * PROGRAM.size, *segment)
    image[text_off:text_off + 0x1000] = b'T' * 0x1000
    image[data_off:] = b'D' * 0x1000 + b'L' * 16
    return image


def fixture(*, ident=None, entry=0x1000, machine=21, phoff=64, count=2, off=0x100, va=0x1000, filesz=16, memsz=32, align=0x100):
    ident = ident or b'\x7fELF\x02\x02\x01' + bytes(9)
    header = HEADER.pack(ident, 2, machine, 1, entry, phoff, 0, 0, 64, 56, count, 0, 0, 0)
    load = PROGRAM.pack(1, 5, off, va, 0, filesz, memsz, align)
    tls = PROGRAM.pack(7, 4, 0x100, 0x1000, 0, 4, 8, 4)
    return (header + load + tls).ljust(0x100, b'\0') + bytes(16)


class TestInspectElf(unittest.TestCase):
    def run_fixture(self, data):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'synthetic.elf'
            path.write_bytes(data)
            return inspect(path)

    def test_valid(self):
        result = self.run_fixture(fixture())
        self.assertEqual(result['entry'], 0x1000)
        self.assertEqual(result['highest_load_end_exclusive'], 0x1020)
        self.assertEqual([s['zero_fill_bytes'] for s in result['segments']], [16, 4])

    def test_truncated(self):
        with self.assertRaises(ValueError): self.run_fixture(b'\x7fELF')

    def test_self_rejected(self):
        with self.assertRaises(ValueError): self.run_fixture(b'SCE\0' + bytes(80))

    def test_little_endian_rejected(self):
        with self.assertRaises(ValueError): self.run_fixture(fixture(ident=b'\x7fELF\x02\x01\x01'+bytes(9)))

    def test_wrong_machine(self):
        with self.assertRaises(ValueError): self.run_fixture(fixture(machine=62))

    def test_invalid_table(self):
        for params in ({'phoff': 999}, {'count': 0}, {'count': 5000}):
            with self.subTest(params=params), self.assertRaises(ValueError): self.run_fixture(fixture(**params))

    def test_invalid_file_range(self):
        for params in ({'off': 0x200}, {'filesz': 64, 'memsz': 64}, {'memsz': 8}):
            with self.subTest(params=params), self.assertRaises(ValueError): self.run_fixture(fixture(**params))

    def test_guest_overflow(self):
        with self.assertRaises(ValueError): self.run_fixture(fixture(va=0xffffff00, memsz=0x200))

    def test_bad_alignment(self):
        for params in ({'align': 3}, {'va': 0x1001}):
            with self.subTest(params=params), self.assertRaises(ValueError): self.run_fixture(fixture(**params))

    def test_entry_unmapped(self):
        with self.assertRaises(ValueError): self.run_fixture(fixture(entry=0x9999))

    def test_smoke_alignment_rejects_each_load(self):
        for index in (0, 1):
            with self.subTest(index=index):
                image = synthetic_layout(0x1000, 0x2000, 0x10000)
                if index == 1:
                    # Correct only the first header to reach the second check.
                    struct.pack_into('>Q', image, HEADER.size + PROGRAM.size - 8, 0x1000)
                with self.assertRaisesRegex(ValueError, f'Segment {index}: invalid alignment'):
                    self.run_fixture(image)

    def test_smoke_aligned_layouts(self):
        for alignment in (0x10000, 0x1000):
            with self.subTest(alignment=alignment):
                image = synthetic_layout(alignment, 2 * alignment, alignment)
                metadata = self.run_fixture(image)
                result = plan(metadata)
                self.assertEqual(result['entry'], 0x20000)
                self.assertEqual(result['mapped_bytes_estimate'], 0x4000)
                self.assertEqual(result['tls_segments'], 1)
                self.assertEqual([(r['start'], r['read'], r['write'], r['execute'])
                                  for r in result['regions']],
                                 [(0x10000, True, False, True), (0x20000, True, True, False)])
                self.assertEqual([s['zero_fill_bytes'] for s in metadata['segments']], [0, 0x1ff0, 48])
                self.assertEqual([s['guest_address'] for s in metadata['segments']],
                                 [0x10000, 0x20000, 0x21000])
                payloads = [image[s['file_offset']:s['file_offset'] + s['file_bytes']]
                            for s in metadata['segments']]
                self.assertEqual(payloads, [b'T' * 4096, b'D' * 4096 + b'L' * 16, b'L' * 16])

    def test_missing_load(self):
        data = bytearray(fixture()); struct.pack_into('>I', data, 64, 0)
        with self.assertRaises(ValueError): self.run_fixture(data)


if __name__ == '__main__': unittest.main()
