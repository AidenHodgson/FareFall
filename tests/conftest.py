import pytest


@pytest.fixture(autouse=True)
def _allow_back_to_back_runs(monkeypatch):
    # The real checker skips a run if another started in the last 100 minutes
    monkeypatch.setenv("FORCE_CHECK", "1")
