from jwt import PyJWKClient, PyJWKSet

from uphold import law


@law
def fix32_what_the_cache_takes_it_gives_back(times: bool) -> bool:
    c = PyJWKClient("https://a.example/k")
    s = PyJWKSet([{"kty": "oct", "k": "QUJD", "kid": "1"}])
    c.jwk_set_cache.put(s)
    return c.get_jwk_set().keys[0].key_id == "1"
