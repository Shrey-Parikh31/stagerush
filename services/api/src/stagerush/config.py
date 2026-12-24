from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="STAGERUSH_")

    database_url: SecretStr
    pool_size: int = 20
    recover_every_seconds: int = 5
