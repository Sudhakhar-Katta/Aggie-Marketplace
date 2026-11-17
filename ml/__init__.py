"""Versioned, per-student pairwise preference learning. No network or database writes."""

from .feature_encoder import encode
from .preference_model import PreferenceModel

__all__ = ["encode", "PreferenceModel"]
