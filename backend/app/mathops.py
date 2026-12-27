"""What the maths tool can do. Apart from mathsolve.py, because that loads sympy (about 2 seconds)
and the server must not wait for it at the start."""

OPERATIONS = (
    "solve",
    "differentiate",
    "integrate",
    "limit",
    "simplify",
    "factor",
    "expand",
    "evaluate",
)


class MathError(ValueError):
    pass
