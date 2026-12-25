from fastapi import Depends, params
from mistralai.client import Mistral
from utils.mistral import caller_mistral_client


def require_caller() -> Mistral:
    return caller_mistral_client(require_caller=True)


dependencies: tuple[params.Depends, ...] = (Depends(require_caller),)
