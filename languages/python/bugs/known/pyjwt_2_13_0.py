from typing import Annotated

from jwt.algorithms import HMACAlgorithm
from jwt.exceptions import InvalidKeyError

from uphold import law
from uphold.values import Given


@law
def fix35_a_set_of_keys_is_no_secret(text: Annotated[str, Given('{"kty":"RSA","n":"AQAB","e":"AQAB"}', '{"keys":[{"kty":"RSA","n":"AQAB","e":"AQAB"}]}')]) -> bool:
    try:
        HMACAlgorithm(HMACAlgorithm.SHA256).prepare_key(text)
    except InvalidKeyError:
        return True
    return False
