import unittest
from types import SimpleNamespace
from unittest.mock import Mock
from server.local_asr import suspect_caption, meaningful, recheck


class CaptionRecheck(unittest.TestCase):
    def test_only_whole_signatures_are_held(self):
        for value in ('中文字幕志愿者', '字幕志愿者小吴', '请不吝点赞 订阅 转发 打赏支持明镜与点点栏目'):
            self.assertTrue(suspect_caption(value))
        for value in ('志愿者在这里', '字幕志愿者帮忙检查了整场演讲的字幕', '他说请不吝点赞订阅', '我们讨论字幕由谁提供'):
            self.assertFalse(suspect_caption(value))

    def test_second_pass_stays_a_draft(self):
        engine = Mock()
        convert = Mock()
        convert.convert.side_effect = lambda s: s
        engine.transcribe.return_value = ([SimpleNamespace(text='讨论如何开班', avg_logprob=-0.3)], None)
        self.assertEqual(recheck(engine, None, convert, '中文字幕志愿者'), ('', '讨论如何开班'))
        engine.transcribe.side_effect = ValueError()
        self.assertEqual(recheck(engine, None, convert, '中文字幕志愿者'), ('', '中文字幕志愿者'))
        self.assertEqual(recheck(engine, None, convert, '举办讲座'), ('举办讲座', None))

    def test_punctuation_only_hallucinations_are_dropped(self):
        for value in ('!!!', '???', '…', '◆?◆?◆?', '❖?❖?♡3❖?', '   ', ''):
            self.assertFalse(meaningful(value))
        for value in ('好', 'OK', '2026年', '第一点'):
            self.assertTrue(meaningful(value))
