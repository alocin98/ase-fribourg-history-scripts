from app.infrastructure.storage import s3 as storage


class FakePaginator:
    def __init__(self, keys, page_size=1000):
        self.keys = keys
        self.page_size = page_size
        self.calls = []

    def paginate(self, **kwargs):
        self.calls.append(kwargs)
        return self._pages()

    async def _pages(self):
        for start in range(0, len(self.keys), self.page_size):
            keys = self.keys[start : start + self.page_size]
            yield {"Contents": [{"Key": key} for key in keys]}


class FakeS3:
    def __init__(self, paginator):
        self.paginator = paginator
        self.deleted = []

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return None

    def get_paginator(self, name):
        assert name == "list_objects_v2"
        return self.paginator

    async def delete_objects(self, *, Bucket, Delete):
        assert len(Delete["Objects"]) <= 1000
        self.deleted.extend(item["Key"] for item in Delete["Objects"])


async def test_delete_prefix_deletes_every_page(monkeypatch):
    keys = [f"document/pages/{index}.png" for index in range(2500)]
    fake = FakeS3(FakePaginator(keys))
    monkeypatch.setattr(storage, "s3_client", lambda: fake)

    await storage.delete_prefix("document/")

    assert fake.deleted == keys
    assert fake.paginator.calls[0]["Prefix"] == "document/"


async def test_delete_prefix_without_objects(monkeypatch):
    fake = FakeS3(FakePaginator([]))
    monkeypatch.setattr(storage, "s3_client", lambda: fake)

    await storage.delete_prefix("document/")

    assert fake.deleted == []
