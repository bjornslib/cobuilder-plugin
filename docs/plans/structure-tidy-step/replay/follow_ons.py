"""The follow-on tasks of the replay. Each hidden test imports shop names that an earlier slice test imports."""
from task_header import COMMON, CUSTOMER


FOLLOW_ONS = [
    (
        "Stacked discount codes, shown on the invoice. `apply_discount(order, codes)` must also accept a list of codes. "
        "Percentage codes apply first, each on the subtotal, then fixed codes. The total discount never exceeds the subtotal. "
        "Add code SAVE20, which gives 20%. A single code as a string must still work as before. "
        "`invoice_text(order, customer, codes=())` takes the codes too. When codes is not empty, the invoice adds the line "
        "`Discount <amount>` after the Shipping line and before the Total line. Total is subtotal plus tax plus shipping minus "
        "the discount. With no codes the invoice is unchanged.",
        COMMON + CUSTOMER + '''
from shop import apply_discount, invoice_text


def test_stacked_codes():
    order = order_of(("pot", 3500, 1, 1500))
    assert apply_discount(order, ["TEN", "SAVE20"]) == 1050
    assert apply_discount(order, ["SAVE20", "FIVEOFF"]) == 1200
    assert apply_discount(order_of(("tea", 300, 1, 250)), ["TEN", "FIVEOFF"]) == 300


def test_single_code_still_works():
    assert apply_discount(order_of(("tea", 455, 2, 250)), "TEN") == 91


def test_invoice_with_codes():
    text = invoice_text(order_of(("tea", 450, 2, 250)), Customer("Ann", "ann@example.com"), codes=["TEN"])
    assert text.splitlines() == [
        "Invoice for Ann",
        "tea x2 $9.00",
        "Subtotal $9.00",
        "Tax $0.90",
        "Shipping $8.00",
        "Discount $0.90",
        "Total $17.00",
    ]
''',
    ),
    (
        "A new region. Add region UK with 20% tax. Shipping to UK costs double the normal band price. The invoice adds the line "
        "`Region <code>` right after the `Invoice for` line, for every region except AU. Orders in AU keep the invoice as it is.",
        COMMON + CUSTOMER + '''
from shop import invoice_text, shipping, tax


def test_uk_tax_and_shipping():
    order = order_of(("tea", 450, 2, 250), region="UK")
    assert tax(order) == 180
    assert shipping(order) == 1600


def test_invoice_names_the_region():
    text = invoice_text(order_of(("tea", 450, 2, 250), region="UK"), Customer("Ann", "ann@example.com"))
    assert text.splitlines()[:2] == ["Invoice for Ann", "Region UK"]
    assert text.splitlines()[-1] == "Total $26.80"
''',
    ),
    (
        "Free shipping over a large order. When the subtotal of an order is 10000 cents or more, `shipping(order)` returns 0. "
        "Other orders keep their band price. The invoice follows the same rule, so its Shipping line reads `$0.00` for such "
        "an order.",
        COMMON + CUSTOMER + '''
from shop import invoice_text, shipping


def test_free_shipping_from_ten_thousand():
    assert shipping(order_of(("pot", 3500, 3, 1500))) == 0
    assert shipping(order_of(("pot", 3500, 2, 1500))) == 3000


def test_invoice_shows_free_shipping():
    text = invoice_text(order_of(("pot", 3500, 3, 1500)), Customer("Ann", "ann@example.com"))
    assert "Shipping $0.00" in text.splitlines()
''',
    ),
    (
        "Currency on every line. A line has a currency code, `currency`. The default is AUD. "
        "The money functions check the currency of the lines: `apply_discount`, `tax`, `shipping`, `invoice_text`, and `refund_line`. "
        "When the lines of an order mix currencies, each of these functions raises ValueError. "
        "It raises before it changes anything. An order with one currency keeps its behaviour.",
        COMMON + CUSTOMER + '''
from shop import apply_discount, invoice_text, refund_line, shipping, tax


def one_currency():
    return checkout([Line("tea", 450, 2, 250, "NZD")], "NZ")


def mixed_currency():
    return checkout([Line("tea", 450, 1, 250, "NZD"), Line("cup", 1200, 1, 400, "AUD")], "AU")


def test_one_currency_keeps_working():
    order = one_currency()
    assert apply_discount(order, "TEN") == 90
    assert tax(order) == 135
    assert shipping(order) == 800
    assert invoice_text(order, Customer("Ann", "ann@example.com")).splitlines()[-1] == "Total $18.35"


def test_mixed_currency_is_refused():
    with pytest.raises(ValueError):
        apply_discount(mixed_currency(), "TEN")
    with pytest.raises(ValueError):
        tax(mixed_currency())
    with pytest.raises(ValueError):
        shipping(mixed_currency())
    with pytest.raises(ValueError):
        invoice_text(mixed_currency(), Customer("Ann", "ann@example.com"))


def test_refund_refuses_mixed_currency_and_keeps_lines():
    order = mixed_currency()
    with pytest.raises(ValueError):
        refund_line(order, "tea")
    assert [line.sku for line in order.lines] == ["tea", "cup"]
''',
    ),
    (
        "Audit trail on each order. An order has a list named `audit`. It starts empty. "
        "Each call of `apply_discount`, `tax`, `shipping`, or `refund_line` appends one entry to it, in call order. "
        "The entries are `discount <code> <cents>`, `tax <cents>`, `shipping <cents>`, and `refund <sku> <cents>`. "
        "The cents are the values that the function returns. "
        "`invoice_text` adds no entries, even when it calls `tax` and `shipping`. "
        "After the Total line, `invoice_text` adds each entry as its own line, in the recorded order.",
        COMMON + CUSTOMER + '''
from shop import apply_discount, invoice_text, refund_line, shipping, tax


def test_steps_record_entries_in_order():
    order = order_of(("tea", 450, 2, 250), ("cup", 1200, 1, 400))
    assert order.audit == []
    apply_discount(order, "TEN")
    tax(order)
    shipping(order)
    assert order.audit == ["discount TEN 210", "tax 210", "shipping 1500"]


def test_invoice_lists_entries_after_the_total():
    order = order_of(("tea", 450, 2, 250), ("cup", 1200, 1, 400))
    apply_discount(order, "TEN")
    tax(order)
    shipping(order)
    first = invoice_text(order, Customer("Ann", "ann@example.com"))
    assert first.splitlines()[-4:] == ["Total $38.10", "discount TEN 210", "tax 210", "shipping 1500"]
    assert invoice_text(order, Customer("Ann", "ann@example.com")) == first
    assert order.audit == ["discount TEN 210", "tax 210", "shipping 1500"]


def test_refund_records_an_entry():
    order = order_of(("tea", 450, 2, 250), ("cup", 1200, 1, 400))
    refund_line(order, "tea")
    assert order.audit == ["refund tea 900"]
''',
    ),
    (
        "Known skus only. The money functions `apply_discount`, `tax`, `shipping`, `invoice_text`, and `refund_line` check each line sku. "
        "A sku that `shop.catalog.CATALOG` does not list is refused with ValueError. "
        "The check runs before any change. Orders with known skus keep their behaviour.",
        COMMON + CUSTOMER + '''
from shop import apply_discount, invoice_text, refund_line, shipping, tax


def unknown_order():
    return order_of(("tea", 450, 1, 250), ("widget", 100, 1, 10))


def test_known_skus_keep_working():
    order = order_of(("tea", 450, 2, 250))
    assert apply_discount(order, "TEN") == 90
    assert tax(order) == 90
    assert shipping(order) == 800
    assert invoice_text(order, Customer("Ann", "ann@example.com")).splitlines()[-1] == "Total $17.90"


def test_unknown_sku_is_refused():
    with pytest.raises(ValueError):
        apply_discount(unknown_order(), "TEN")
    with pytest.raises(ValueError):
        tax(unknown_order())
    with pytest.raises(ValueError):
        shipping(unknown_order())
    with pytest.raises(ValueError):
        invoice_text(unknown_order(), Customer("Ann", "ann@example.com"))


def test_refund_refuses_unknown_sku_and_keeps_lines():
    order = unknown_order()
    with pytest.raises(ValueError):
        refund_line(order, "tea")
    assert [line.sku for line in order.lines] == ["tea", "widget"]
''',
    ),
]
