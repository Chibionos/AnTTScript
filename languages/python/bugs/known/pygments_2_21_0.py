import time
from typing import Annotated

from pygments.lexers import BatchLexer, PhpLexer

from uphold import law
from uphold.values import Given


def spent(lexer, text):
    t = time.process_time()
    list(lexer.get_tokens(text))
    return time.process_time() - t


@law
def fix19_four_more_escapes_cost_little(n: Annotated[int, Given(14, 18, 22)]) -> bool:
    return spent(BatchLexer(), "if " + "^a" * (n + 4) + " NEQ x echo y\n") < 0.01 + 5 * spent(BatchLexer(), "if " + "^a" * n + " NEQ x echo y\n")


@law
def fix20_twice_the_text_takes_about_twice_as_long(n: Annotated[int, Given(1000, 1500)]) -> bool:
    return spent(PhpLexer(), "<?php\n" + "$a = <<<EOT\nline\n" * 2 * n) < 0.03 + 2.5 * spent(PhpLexer(), "<?php\n" + "$a = <<<EOT\nline\n" * n)
