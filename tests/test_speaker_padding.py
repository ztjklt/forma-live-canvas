"""No real model or audio needed. Speaker enrollment ignores VAD padding."""
import unittest
from unittest.mock import Mock
import numpy as np
from server.local_asr import Speakers


class PaddedTurn(unittest.TestCase):
    def test_short_acknowledgment_never_creates_a_voice(self):
        model = Speakers.__new__(Speakers)
        model.centers = []
        model.embedding = Mock(return_value=np.array([1., 0.]))
        audio = np.zeros(19200, dtype=np.float32)
        audio[4800:12800] = .2  # 300 ms pre-roll + 500 ms speech + 400 ms tail
        self.assertEqual(model.match(audio), (None, 'short'))
        self.assertEqual(model.centers, [])
        model.embedding.assert_not_called()
