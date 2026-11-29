"""The shared test header of the slices and the follow-on tasks."""

COMMON = '''import pytest

from shop.cart import checkout
from shop.line import Line


def order_of(*items, region="AU"):
    return checkout([Line(sku, price, qty, weight) for sku, price, qty, weight in items], region)
'''

CUSTOMER = "from shop.customer import Customer\n"
