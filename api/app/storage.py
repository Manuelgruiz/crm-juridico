"""Supabase Storage client. Every call carries the user's token, so Storage RLS applies."""

from typing import Annotated, Protocol
from urllib.parse import quote

import httpx
from fastapi import Depends

from app.config import Settings, get_settings

BUCKET = "documents"


class Storage(Protocol):
    def create_upload_url(self, path: str, access_token: str) -> str: ...
    def create_download_url(self, path: str, access_token: str, expires_in: int) -> str: ...
    def download(self, path: str, access_token: str) -> bytes: ...


class StorageError(Exception):
    pass


class SupabaseStorage:
    def __init__(self, settings: Settings):
        self.base = f"{settings.supabase_url}/storage/v1"
        self.anon_key = settings.supabase_anon_key

    def _post(self, endpoint: str, path: str, access_token: str, body: dict) -> dict:
        response = httpx.post(
            f"{self.base}/{endpoint}/{BUCKET}/{quote(path)}",
            json=body,
            headers={"Authorization": f"Bearer {access_token}", "apikey": self.anon_key},
            timeout=10,
        )
        if response.status_code >= 400:
            raise StorageError(f"Storage error {response.status_code}")
        return response.json()

    def create_upload_url(self, path: str, access_token: str) -> str:
        return self.base + self._post("object/upload/sign", path, access_token, {})["url"]

    def create_download_url(self, path: str, access_token: str, expires_in: int) -> str:
        data = self._post("object/sign", path, access_token, {"expiresIn": expires_in})
        return self.base + data["signedURL"]

    def download(self, path: str, access_token: str) -> bytes:
        response = httpx.get(
            f"{self.base}/object/authenticated/{BUCKET}/{quote(path)}",
            headers={"Authorization": f"Bearer {access_token}", "apikey": self.anon_key},
            timeout=30,
        )
        if response.status_code >= 400:
            raise StorageError(f"Storage error {response.status_code}")
        return response.content


def get_storage(settings: Annotated[Settings, Depends(get_settings)]) -> Storage:
    return SupabaseStorage(settings)


StorageDep = Annotated[Storage, Depends(get_storage)]
