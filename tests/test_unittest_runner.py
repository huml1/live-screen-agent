"""Allows running all offline pytest-style tests via built-in `python -m unittest discover -s tests -v`."""
from __future__ import annotations

import unittest

from tests import test_agent_logic, test_decision2, test_win_control


class OfflineSuiteTests(unittest.TestCase):
    pass


for _mod in (test_win_control, test_decision2, test_agent_logic):
    for _name in sorted(dir(_mod)):
        if _name.startswith("test_"):
            _fn = getattr(_mod, _name)
            setattr(OfflineSuiteTests, f"{_mod.__name__.split('.')[-1]}__{_name}", lambda self, f=_fn: f())
