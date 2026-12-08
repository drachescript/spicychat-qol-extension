import unittest
import json
import tempfile
from pathlib import Path
from release_version import manifest_version, changelog_section, new_release_allowed, validate_source
from build_extension import output_name

class ReleaseVersionTests(unittest.TestCase):
    def test_one_version(self):
        self.assertEqual(manifest_version({'version':'0.3.2'}), '0.3.2')
        for manifest in ({'version':'0.3.02'}, {'version':'0.3.2','version_name':'0.3.2'}, {'version':'0.3.65536'}, {'version':'0.0.0'}, {}):
            with self.subTest(manifest=manifest), self.assertRaises(ValueError):
                manifest_version(manifest)

    def test_history_and_current_section(self):
        text = '## 0.3.2\n- Current\n\n## 0.3.02\n- Historical\n\n## 0.3.01\n- Earlier\n'
        self.assertEqual(changelog_section(text,'0.3.2'), '## 0.3.2\n- Current')
        with self.assertRaises(ValueError):
            changelog_section(text,'0.3.3')
        with self.assertRaises(ValueError):
            changelog_section(text + '\n## 0.3.2\n- Duplicate', '0.3.2')

    def test_stale_manifest_cannot_select_old_release_section(self):
        text = '# SpicyChat QoL changelog\n\n## 0.3.19\n### Composer\n- New release\n\n## 0.3.18\n- Older release\n'
        with self.assertRaisesRegex(ValueError, r"manifest.version='0\.3\.18'.*heading='0\.3\.19'"):
            changelog_section(text, '0.3.18')
        self.assertEqual(changelog_section(text, '0.3.19'), '## 0.3.19\n### Composer\n- New release')

    def test_source_validation_blocks_both_version_mismatch_directions(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'CHANGELOG.md').write_text(
                '# Changelog\n\n## 0.3.19\n- Current\n\n## 0.3.18\n- Previous\n',
                encoding='utf-8')
            for version in ('0.3.18', '0.3.20'):
                (root / 'manifest.json').write_text(json.dumps({'version': version}), encoding='utf-8')
                with self.subTest(version=version), self.assertRaisesRegex(ValueError, 'version mismatch'):
                    validate_source(root)
            (root / 'manifest.json').write_text(json.dumps({'version': '0.3.19'}), encoding='utf-8')
            self.assertEqual(validate_source(root), '0.3.19')
            # Same-version changelog corrections and rebuilds remain valid.
            (root / 'CHANGELOG.md').write_text('## 0.3.19\n- Hotfix\n', encoding='utf-8')
            self.assertEqual(validate_source(root), '0.3.19')

    def test_missing_or_noncanonical_current_heading(self):
        for text in ('# Changelog\n', '## Unreleased\n- Pending\n## 0.3.19\n- Current',
                     '## 0.3.019\n- Padded\n## 0.3.19\n- Historical'):
            with self.subTest(text=text), self.assertRaises(ValueError):
                changelog_section(text, '0.3.19')

    def test_preserve_historical_tags(self):
        historical = ['v0.3.02','v0.3.01','v0.3.1','v0.3.0','dev-build']
        self.assertTrue(new_release_allowed('0.3.2',historical))
        self.assertFalse(new_release_allowed('0.3.2',historical+['v0.3.2']))
        with self.assertRaises(ValueError):
            new_release_allowed('0.3.1',historical+['v0.3.2'])
        self.assertTrue(new_release_allowed('0.3.3',historical+['v0.3.2']))

    def test_package_names(self):
        for target in ('chrome','firefox'):
            self.assertEqual(output_name('0.3.2',{},False,target),f'spicychat-qol-v0.3.2-{target}.zip')
            self.assertEqual(output_name('0.3.2',{'filenameSuffix':'custom'},False,target),f'spicychat-qol-custom-v0.3.2-{target}.zip')
            self.assertEqual(output_name('0.3.2',{},True,target),f'spicychat-qol-dev-{target}.zip')

if __name__ == '__main__':
    unittest.main()
