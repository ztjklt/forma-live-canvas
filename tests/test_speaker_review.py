"""Offline tests. Run with .venv/bin/python -B -m unittest tests.test_speaker_review."""
import unittest
from unittest.mock import Mock

import numpy as np
from server.local_asr import Speakers


class SpeakerReview(unittest.TestCase):
    def setUp(self):
        self.model = Speakers.__new__(Speakers)
        self.first = np.array([1., 0.])
        self.second = np.array([0., 1.])
        self.model.centers = [self.first]
        self.audio = np.full(80000, .1, dtype=np.float32)

    def test_short_turn_not_enrolled(self):
        self.assertEqual(self.model.match(self.audio[:12000]), (None, 'short'))
        self.assertEqual(len(self.model.centers), 1)

    def test_weak_match_does_not_change_identity(self):
        self.model.embedding = Mock(return_value=np.array([.45, np.sqrt(1 - .45**2)]))
        self.assertEqual(self.model.match(self.audio[:32000]), (1, 'uncertain'))
        self.assertIs(self.model.centers[0], self.first)

    def test_changed_voice_not_enrolled(self):
        self.model.embedding = Mock(side_effect=[self.second, self.first, self.second])
        self.assertEqual(self.model.match(self.audio), (None, 'change'))
        self.assertEqual(len(self.model.centers), 1)

    def test_requires_two_long_enough_active_windows(self):
        self.model.embedding = Mock(return_value=self.first)
        self.assertFalse(self.model.different_ends(self.audio[:79999]))
        self.audio[-32000:] = 0
        self.assertFalse(self.model.different_ends(self.audio))
        self.model.embedding.assert_not_called()

    def test_unavailable_window_asks_for_review_without_enrolling(self):
        self.model.embedding = Mock(side_effect=[self.first, RuntimeError('embedding unavailable')])
        self.assertEqual(self.model.match(self.audio), (None, 'uncertain'))
        self.assertEqual(len(self.model.centers), 1)

    def test_normal_turns_still_get_numbers(self):
        self.model.embedding = Mock(return_value=self.second)
        self.assertEqual(self.model.match(self.audio), (2, None))
        self.assertEqual(self.model.match(self.audio), (2, None))
