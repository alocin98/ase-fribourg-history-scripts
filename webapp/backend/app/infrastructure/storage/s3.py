import aioboto3
from botocore.exceptions import ClientError
from botocore.response import StreamingBody

from app.core.config import settings

session = aioboto3.Session()


def s3_client():
    return session.client(
        "s3",
        endpoint_url=settings.BUCKET_URL,
        aws_access_key_id=settings.BUCKET_ACCESS_KEY,
        aws_secret_access_key=settings.BUCKET_SECRET_KEY,
        region_name="eu-central-2",
    )


async def ensure_bucket() -> None:
    async with s3_client() as s3:
        try:
            await s3.create_bucket(Bucket=settings.BUCKET_NAME)
        except ClientError as error:
            error_code = error.response["Error"]["Code"]

            if error_code != "BucketAlreadyOwnedByYou":
                raise


async def upload_file(file_path: str, object_key: str) -> None:
    async with s3_client() as s3:
        with open(file_path, "rb") as file:
            await s3.upload_fileobj(
                file,
                settings.BUCKET_NAME,
                object_key,
            )


async def download_file(object_key: str) -> bytes:
    async with s3_client() as s3:
        response = await s3.get_object(
            Bucket=settings.BUCKET_NAME,
            Key=object_key,
        )

        body: StreamingBody = response["Body"]
        return await body.read()


async def download_file_to_path(object_key: str, file_path: str) -> None:
    async with s3_client() as s3:
        response = await s3.get_object(
            Bucket=settings.BUCKET_NAME,
            Key=object_key,
        )

        body: StreamingBody = response["Body"]
        with open(file_path, "wb") as file:
            while chunk := await body.read(1024 * 1024):
                file.write(chunk)


async def delete_file(object_key: str) -> None:
    async with s3_client() as s3:
        await s3.delete_object(
            Bucket=settings.BUCKET_NAME,
            Key=object_key,
        )


async def delete_prefix(prefix: str) -> None:
    # list_objects_v2 returns at most 1000 keys per call: go through every page,
    # otherwise documents with more than 1000 pages leave images behind.
    # Each page holds at most 1000 keys, the limit of one delete_objects call.
    async with s3_client() as s3:
        paginator = s3.get_paginator("list_objects_v2")
        async for page in paginator.paginate(
            Bucket=settings.BUCKET_NAME,
            Prefix=prefix,
        ):
            objects = page.get("Contents", [])
            if objects:
                await s3.delete_objects(
                    Bucket=settings.BUCKET_NAME,
                    Delete={
                        "Objects": [{"Key": item["Key"]} for item in objects],
                    },
                )
