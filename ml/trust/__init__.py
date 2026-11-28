"""User trust scoring: event model (events.py), rule-based suspicion score (scoring.py), simulator (simulator.py),
evaluation (evaluation.py), emulator seeding (seed.py) and the preview export for /admin (export_preview.py).

Flags only queue a student for a human moderator on /admin. Nothing here bans, hides or restricts anyone.
Standard-library Python 3.11+, like the rest of ml/. Submodules are imported directly (no eager imports here)
so `python -m ml.trust.<module>` runs cleanly.
"""
