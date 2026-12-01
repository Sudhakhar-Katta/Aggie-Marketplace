"""Where the agent reads events/chats and writes scores/findings.

SimStore      in memory, from the simulator (offline; nothing leaves the machine except Claude calls).
FirestoreStore the app's Firestore: the local emulator by default, the real project only with live=True.

Collections (all admin-read-only in firestore.rules, written only by trusted server code):
  trustEvents/{id}       events, written by /api/trust/events (or seed)
  trustQueue/{uid}       "rescore this student", written next to each event, and by the agent when it can't load their chats
  trustSubjects/{uid}    displayName + account createdAt, so scoring needs no Auth lookups
  trustScores/{uid}      rule-based score (score_document)
  trustFindings/{uid}    Claude's finding + the moderator's decision
  chatFlags/{id}         risky messages from the chat monitor
  trustAgent/state       chat monitor cursor
"""

from __future__ import annotations

import hashlib
import os
from typing import Any

from .sim_context import simulate_context


class SimStore:
    def __init__(self, sim: dict, context: dict | None = None):
        self.sim = sim
        self.context = context or simulate_context(sim)
        self.subjects = {u["uid"]: u for u in sim["users"]}
        self.queue = list(self.subjects)
        self.scores: dict[str, dict] = {}
        self.findings: dict[str, dict] = {}
        self.flags: list[dict] = []
        self._events: dict[str, list[dict]] = {}
        for e in sim["events"]:
            self._events.setdefault(e["subjectId"], []).append(e)

    def pending(self) -> list[str]:
        return list(self.queue)

    def clear_pending(self, uid: str) -> None:
        self.queue = [u for u in self.queue if u != uid]

    def write_pending(self, uid: str, doc: dict) -> None:
        self.queue.append(uid)

    def subject(self, uid: str) -> dict | None:
        return self.subjects.get(uid)

    def events_for(self, uid: str) -> list[dict]:
        return self._events.get(uid, [])

    def previous_score(self, uid: str) -> dict | None:
        return self.scores.get(uid)

    def write_score(self, uid: str, doc: dict) -> None:
        self.scores[uid] = doc

    def finding(self, uid: str) -> dict | None:
        return self.findings.get(uid)

    def write_finding(self, uid: str, doc: dict) -> None:
        self.findings[uid] = doc

    def conversations_for(self, uid: str) -> list[dict]:
        return [c for c in self.context["conversations"].values() if uid in c["participantIds"]]

    def messages_for(self, conversation_id: str) -> list[dict]:
        return self.context["messages"].get(conversation_id, [])

    def listing(self, conversation: dict) -> dict | None:
        return self.context["listings"].get(conversation["listingId"])

    def write_chat_flags(self, flags: list[dict]) -> None:
        self.flags += flags


class FirestoreStore:
    def __init__(self, live: bool = False, env: dict | None = None):
        env = dict(os.environ if env is None else env)
        from google.cloud import firestore  # optional dependency: pip install -r ml/trust/requirements.txt

        emulator = env.get("FIRESTORE_EMULATOR_HOST")
        project = env.get("GCLOUD_PROJECT") or env.get("NEXT_PUBLIC_FIREBASE_PROJECT_ID") or "demo-aggie-furniture-plus"
        if emulator:
            if not project.startswith("demo-"):
                raise RuntimeError(f'Refusing to mix the emulator with project "{project}". Use a demo- project id.')
            self.db = firestore.Client(project=project)
        else:
            if not live:
                raise RuntimeError("FIRESTORE_EMULATOR_HOST is not set. Pass --live to run against the real Firebase project.")
            credentials = None
            if env.get("FIREBASE_ADMIN_CLIENT_EMAIL") and env.get("FIREBASE_ADMIN_PRIVATE_KEY"):
                from google.oauth2 import service_account
                credentials = service_account.Credentials.from_service_account_info({
                    "type": "service_account", "project_id": project, "client_email": env["FIREBASE_ADMIN_CLIENT_EMAIL"],
                    "private_key": env["FIREBASE_ADMIN_PRIVATE_KEY"].replace("\\n", "\n"), "token_uri": "https://oauth2.googleapis.com/token"})
            self.db = firestore.Client(project=project, credentials=credentials)
        self.project = project
        self.emulator = bool(emulator)
        self._firestore = firestore

    def pending(self) -> list[str]:
        return [doc.id for doc in self.db.collection("trustQueue").limit(200).stream()]

    def clear_pending(self, uid: str) -> None:
        self.db.document(f"trustQueue/{uid}").delete()

    def write_pending(self, uid: str, doc: dict) -> None:
        self.db.document(f"trustQueue/{uid}").set(doc)

    def subject(self, uid: str) -> dict | None:
        snap = self.db.document(f"trustSubjects/{uid}").get()
        return {"uid": uid, **snap.to_dict()} if snap.exists else None

    def events_for(self, uid: str) -> list[dict]:
        return [doc.to_dict() for doc in self.db.collection("trustEvents").where("subjectId", "==", uid).stream()]

    def previous_score(self, uid: str) -> dict | None:
        snap = self.db.document(f"trustScores/{uid}").get()
        return snap.to_dict() if snap.exists else None

    def write_score(self, uid: str, doc: dict) -> None:
        self.db.document(f"trustScores/{uid}").set(doc)

    def finding(self, uid: str) -> dict | None:
        snap = self.db.document(f"trustFindings/{uid}").get()
        return snap.to_dict() if snap.exists else None

    def write_finding(self, uid: str, doc: dict) -> None:
        self.db.document(f"trustFindings/{uid}").set(doc)

    def conversations_for(self, uid: str) -> list[dict]:
        query = self.db.collection("conversations").where("participantIds", "array_contains", uid)
        return sorted(({"id": d.id, **d.to_dict()} for d in query.stream()), key=lambda c: c.get("createdAt", 0), reverse=True)

    def messages_for(self, conversation_id: str) -> list[dict]:
        query = self.db.collection(f"conversations/{conversation_id}/messages").order_by("createdAt")
        return [{"id": d.id, **d.to_dict()} for d in query.stream()]

    def listing(self, conversation: dict) -> dict | None:
        snap = self.db.document(f"listings/{conversation['listingId']}").get()
        if snap.exists:
            return {"id": snap.id, **snap.to_dict()}
        return conversation.get("demoListing")  # simulated conversations carry their (fictional) listing inline

    # ---- chat monitor ----
    def chat_cursor(self) -> int | None:
        snap = self.db.document("trustAgent/state").get()
        return (snap.to_dict() or {}).get("chatCursor") if snap.exists else None

    def chat_retries(self) -> dict[str, list[str]]:
        """Unchecked message ids by conversation, for chats whose last check failed."""
        state = self.db.document("trustAgent/state").get().to_dict() or {}
        return {r["conversationId"]: r["messageIds"] for r in state.get("chatRetries", [])}

    def set_chat_cursor(self, value: int, retries: dict[str, list[str]] | None = None) -> None:
        """Saved together, so the cursor never moves past messages that still need checking. The retries are a list
        because merge=True replaces lists, but keeps old keys in maps."""
        self.db.document("trustAgent/state").set({"chatCursor": value, "chatRetries": [
            {"conversationId": cid, "messageIds": ids} for cid, ids in (retries or {}).items()]}, merge=True)

    def new_messages(self, since: int) -> list[dict]:
        """Messages created after `since` across all conversations (needs the messages.createdAt collection-group index)."""
        query = self.db.collection_group("messages").where("createdAt", ">", since).order_by("createdAt").limit(500)
        return [{"id": d.id, "conversationId": d.reference.parent.parent.id, **d.to_dict()} for d in query.stream()]

    def conversation(self, conversation_id: str) -> dict | None:
        snap = self.db.document(f"conversations/{conversation_id}").get()
        return {"id": snap.id, **snap.to_dict()} if snap.exists else None

    def write_chat_flags(self, flags: list[dict]) -> None:
        for flag in flags:
            flag_id = f"{flag['conversationId']}_{flag['messageId']}"
            if len(flag_id.encode()) > 1500:  # over Firestore's limit (older chats and messages can have very long ids)
                flag_id = hashlib.sha256(flag_id.encode()).hexdigest()
            self.db.document(f"chatFlags/{flag_id}").set(flag)
