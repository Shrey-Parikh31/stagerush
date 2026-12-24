from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="STAGERUSH_")

    database_url: SecretStr
    pool_size: int = 20
    recover_every_seconds: int = 5
    # Shows sign-in codes on the page, because no text messages are sent yet. Anyone could then sign
    # in as anyone, so this must stay off anywhere real people can reach.
    demo_codes: bool = False
