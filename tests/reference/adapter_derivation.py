"""The equations of docs/DERIVATIONS.md, section 1, checked without rounding.

The search for an adapter that a calibration forgot is a derivation of this program, so every step of it is put to the
test here, apart from the program. Numbers are fractions with a real and an imaginary part: an equation holds exactly
or it fails. Both sides are quotients of polynomials of low degree, so if they differed they would agree at a random
point with a probability below one in ten thousand: the degree over the 2 000 001 values that each part is drawn from
(Schwartz 1980, 10.1145/322217.322225).

Nothing of the product is used. Equation numbers are those of the document."""
import random
from fractions import Fraction

random.seed(20270101)


class Q:
    """A complex number with exact parts."""
    def __init__(self, re, im=0):
        self.re, self.im = Fraction(re), Fraction(im)

    def __add__(self, o): o = q(o); return Q(self.re + o.re, self.im + o.im)
    def __sub__(self, o): o = q(o); return Q(self.re - o.re, self.im - o.im)
    def __mul__(self, o): o = q(o); return Q(self.re * o.re - self.im * o.im, self.re * o.im + self.im * o.re)
    def __truediv__(self, o):
        o = q(o)
        n = o.re ** 2 + o.im ** 2
        return Q((self.re * o.re + self.im * o.im) / n, (self.im * o.re - self.re * o.im) / n)
    def __eq__(self, o): o = q(o); return self.re == o.re and self.im == o.im
    def __neg__(self): return Q(-self.re, -self.im)
    def __abs__(self): return float(self.re ** 2 + self.im ** 2) ** 0.5
    __radd__ = __add__
    __rmul__ = __mul__
    def __rsub__(self, o): return q(o) - self
    def __rtruediv__(self, o): return q(o) / self


q = lambda v: v if isinstance(v, Q) else Q(v)
some = lambda size=1: Q(Fraction(random.randint(-10 ** 6, 10 ** 6), 10 ** 6) * size, Fraction(random.randint(-10 ** 6, 10 ** 6), 10 ** 6) * size)


def reading(x, y, gf, gr, s):
    """What an analyzer without any correction shows for a device s: the signal flow itself, solved as linear equations
    for the waves, not the twelve-term formulas. Port 1 is driven first, then port 2; the other side ends in gf or gr."""
    def drive(source, x, y, s, end):
        # Unknown waves: into and out of the device at both of its ports, and out of the far error box.
        # a1 = x10 + x11 b1;  b1 = s11 a1 + s12 a2;  b2 = s21 a1 + s22 a2;  a2 = y00 b2 + y01 g;  g = end (y10 b2 + y11 g)
        rows = [[1, -x[1][1], 0, 0, 0, x[1][0]], [-s[0][0], 1, -s[0][1], 0, 0, 0], [-s[1][0], 0, -s[1][1], 1, 0, 0],
                [0, 0, 1, -y[0][0], -y[0][1], 0], [0, 0, 0, -end * y[1][0], 1 - end * y[1][1], 0]]
        a1, b1, a2, b2, g = solve([[q(v) for v in r] for r in rows])
        return x[0][0] + x[0][1] * b1, y[1][0] * b2 + y[1][1] * g
    turned = [[s[1][1], s[1][0]], [s[0][1], s[0][0]]]
    flip = lambda b: [[b[1][1], b[1][0]], [b[0][1], b[0][0]]]
    m11, m21 = drive(1, x, y, s, gf)
    m22, m12 = drive(2, flip(y), flip(x), turned, gr)
    return [[m11, m12], [m21, m22]]


def solve(m):
    n = len(m)
    for i in range(n):
        p = next(k for k in range(i, n) if not m[k][i] == 0)
        m[i], m[p] = m[p], m[i]
        m[i] = [v / m[i][i] for v in m[i]]
        for k in range(n):
            if k != i:
                m[k] = [a - m[k][i] * b for a, b in zip(m[k], m[i])]
    return [r[n] for r in m]


def terms(x, y, gf, gr):
    """Equation (1). x and y are the error boxes of port 1 and 2, seen from the analyzer and from the device."""
    (e00, e01), (e10, e11) = x
    (e22, e23), (e32, e33) = y
    return dict(DF=e00, SF=e11, RF=e10 * e01, LF=e22 + e23 * e32 * gf / (1 - e33 * gf), TF=e10 * e32 / (1 - e33 * gf),
                DR=e33, SR=e22, RR=e23 * e32, LR=e11 + e10 * e01 * gr / (1 - e00 * gr), TR=e23 * e01 / (1 - e00 * gr))


def embed(e, s):
    """The twelve-term formulas: what the analyzer shows for s, by the terms alone."""
    (a, c), (b, d) = s
    det = a * d - b * c
    f, r = 1 - e['SF'] * a - e['LF'] * d + e['SF'] * e['LF'] * det, 1 - e['SR'] * d - e['LR'] * a + e['SR'] * e['LR'] * det
    return [[e['DF'] + e['RF'] * (a - e['LF'] * det) / f, e['TR'] * c / r], [e['TF'] * b / f, e['DR'] + e['RR'] * (d - e['LR'] * det) / r]]


def calibrated(e, m, taken):
    """Load match and transmission tracking as an analyzer works them out, which takes its thru for one without
    reflection and with transmission `taken`. The one-port terms are those of e."""
    rho = lambda v, d, s, r: (v - d) / (r + s * (v - d))
    f, r = rho(m[0][0], e['DF'], e['SF'], e['RF']), rho(m[1][1], e['DR'], e['SR'], e['RR'])
    return dict(e, LF=f / taken / taken, TF=m[1][0] * (1 - e['SF'] * f) / taken, LR=r / taken / taken, TR=m[0][1] * (1 - e['SR'] * r) / taken)


def correct(e, m):
    """The other way round: the device that belongs to a reading."""
    a, b, c, d = (m[0][0] - e['DF']) / e['RF'], m[1][0] / e['TF'], m[0][1] / e['TR'], (m[1][1] - e['DR']) / e['RR']
    n = (1 + a * e['SF']) * (1 + d * e['SR']) - b * c * e['LF'] * e['LR']
    return [[(a * (1 + d * e['SR']) - e['LF'] * b * c) / n, c * (1 + a * (e['SF'] - e['LR'])) / n],
            [b * (1 + d * (e['SR'] - e['LF'])) / n, (d * (1 + a * e['SF']) - e['LR'] * b * c) / n]]


def same(a, b, what):
    assert all(x == y for r, s in zip(a, b) for x, y in zip(r, s)) if isinstance(a, list) else a == b, what


def balance(e):
    return (e['RR'] + e['DR'] * (e['LF'] - e['SR'])) * (e['RF'] + e['DF'] * (e['LR'] - e['SF']))


def coefficients(e):
    a, b, c, d = e['RR'] - e['DR'] * e['SR'], e['DR'] * e['LF'], e['RF'] - e['DF'] * e['SF'], e['DF'] * e['LR']
    return a, b, c, d, e['TF'] * e['TR']


rounds = 60
for _ in range(rounds):
    x, y = [[some(), some()], [some(), some()]], [[some(), some()], [some(), some()]]
    gf, gr, device = some(), some(), [[some(), some()], [some(), some()]]
    true = terms(x, y, gf, gr)
    same(reading(x, y, gf, gr, device), embed(true, device), 'equation (1): the terms describe the hardware')
    same(balance(true), true['TF'] * true['TR'], 'equation (2): both directions belong together')
    same(true['RR'] + true['DR'] * (true['LF'] - true['SR']), true['RR'] / (1 - true['DR'] * gf), 'equation (3)')
    # The thru really lets T through; the analyzer takes T0 for granted.
    T, T0 = some(), some()
    t = T / T0
    wrong = calibrated(true, reading(x, y, gf, gr, [[q(0), T], [T, q(0)]]), T0)
    for k, by in dict(DF=1, SF=1, RF=1, LF=t * t, TF=t, DR=1, SR=1, RR=1, LR=t * t, TR=t).items():
        same(wrong[k], true[k] * by, 'equation (4): ' + k)
    a, b, c, d, p = coefficients(wrong)
    u = t * t
    same(a * c * u * u + (a * d + b * c - p) * u + b * d, q(0), 'equation (5): the quadratic')
    other = b * d / (a * c * u)
    same(a * c * other * other + (a * d + b * c - p) * other + b * d, q(0), 'equation (6): the second solution')
    same(wrong['LF'] / other, true['LF'] * u / other, 'equation (7): the load match that it would need')
    # Different transmission in the two directions: only the product comes out.
    T12 = some()
    uneven = calibrated(true, reading(x, y, gf, gr, [[q(0), T12], [T, q(0)]]), q(1))
    a, b, c, d, p = coefficients(uneven)
    u = T * T12
    same(a * c * u * u + (a * d + b * c - p) * u + b * d, q(0), 'an adapter with two directions')
    # Undo the wrong terms and use the right ones: the device itself.
    shown = reading(x, y, gf, gr, device)
    right = dict(wrong, LF=wrong['LF'] / (t * t), TF=wrong['TF'] / t, LR=wrong['LR'] / (t * t), TR=wrong['TR'] / t)
    same(embed(right, device), shown, 'equation (12): the corrected terms give the reading')
    # The switch terms, out of a calibration that is right.
    for load, far, direct, track, g in (('LF', 'SR', 'DR', 'RR', gf), ('LR', 'SF', 'DF', 'RF', gr)):
        z = (true[load] - true[far]) / true[track]
        same(z / (1 + true[direct] * z), g, 'equation (1) solved for the switch terms')
    # An adapter with reflections, for which the analyzer again put a thru of T0. Its terms hold the reading of the thru.
    part = [[some(), T], [T, some()]]
    m = reading(x, y, gf, gr, part)
    wrong = calibrated(true, m, T0)
    same(embed(wrong, [[q(0), T0], [T0, q(0)]]), m, 'the reading of the thru comes back from the wrong terms')
    den = 1 - m[0][1] * m[1][0] * gf * gr
    free = [[(m[0][0] - m[0][1] * m[1][0] * gf) / den, (m[0][1] - m[0][0] * m[0][1] * gr) / den],
            [(m[1][0] - m[1][1] * m[1][0] * gf) / den, (m[1][1] - m[0][1] * m[1][0] * gr) / den]]
    same(free, reading(x, y, q(0), q(0), part), 'equation (15): the reading without the switch terms')
    # k² = ERF ERR has no root among the fractions. Only k² matters to what follows, so one of the two places gets all of it.
    n = [[(free[0][0] - true['DF']) / true['RF'], free[0][1]], [free[1][0] / (true['RF'] * true['RR']), (free[1][1] - true['DR']) / true['RR']]]
    i, j, k, l = 1 + n[0][0] * true['SF'], n[0][1] * true['SR'], n[1][0] * true['SF'], 1 + n[1][1] * true['SR']
    det = i * l - j * k
    found = [[(l * n[0][0] - j * n[1][0]) / det, (l * n[0][1] - j * n[1][1]) / det], [(i * n[1][0] - k * n[0][0]) / det, (i * n[1][1] - k * n[0][1]) / det]]
    same([[found[0][0], found[1][1], found[0][1] * found[1][0]]], [[part[0][0], part[1][1], T * T]], 'equation (16): reflections and squared transmission')
    for p, o, D, S, R, L, W, got in ((0, 1, 'DF', 'SF', 'RF', 'LF', 'TF', m[1][0]), (1, 0, 'DR', 'SR', 'RR', 'LR', 'TR', m[0][1])):
        rho = (m[p][p] - true[D]) / (true[R] + true[S] * (m[p][p] - true[D]))
        load = (rho - part[p][p]) / (T * T + part[o][o] * (rho - part[p][p]))
        same(load, true[L], 'equation (17): load match')
        inner = part[0][0] * part[1][1] - T * T
        same(got * (1 - true[S] * part[p][p] - load * part[o][o] + true[S] * load * inner) / T, true[W], 'equation (17): transmission tracking')
    # A part with equal directions, corrected with the terms that are wrong by equation (4): how far its directions come apart.
    device[0][1] = device[1][0]
    shown = reading(x, y, gf, gr, device)
    u = t * t
    wrong = dict(true, LF=true['LF'] * u, LR=true['LR'] * u, TF=true['TF'] * t, TR=true['TR'] * t)
    seen = correct(wrong, shown)
    same(correct(true, shown), device, 'the correction itself')
    v, w = (shown[0][0] - true['DF']) / true['RF'], (shown[1][1] - true['DR']) / true['RR']
    same(seen[1][0] / seen[0][1], (1 + w * (true['SR'] - u * true['LF'])) * (1 + v * (true['SF'] - true['LR']))
         / ((1 + v * (true['SF'] - u * true['LR'])) * (1 + w * (true['SR'] - true['LF']))), 'equation (18): the directions come apart')

# Equation (11), first order in the reflections of the adapter: the error left over has to fall with their square.
worst = 0
for _ in range(rounds):
    x, y = [[some(.1), some()], [some(), some(.2)]], [[some(.2), some()], [some(), some(.1)]]
    true = terms(x, y, some(.2), some(.2))
    T, r1, r2 = some(), some(), some()
    u = T * T
    a, c = true['RR'] - true['DR'] * true['SR'], true['RF'] - true['DF'] * true['SF']
    P, W = a * u + true['DR'] * true['LF'] * u, c * u + true['DF'] * true['LR'] * u
    first = ((r1 * (true['DR'] / P - true['LR'] + true['DF'] * u * true['LR'] * true['LR'] / W)
              + r2 * (true['DF'] / W - true['LF'] + true['DR'] * u * true['LF'] * true['LF'] / P))
             / (1 - a * u / P - c * u / W))

    def miss(h):
        """Relative error of t² for reflections h r1 and h r2, less what equation (11) says, from the quadratic itself."""
        seen = calibrated(true, reading(x, y, GF, GR, [[h * r1, T], [T, h * r2]]), q(1))
        aa, bb, cc, dd, p = coefficients(seen)
        z = u * (1 + h * first)  # one exact step of Newton's method from there shows how far the solution is
        g, slope = aa * cc * z * z + (aa * dd + bb * cc - p) * z + bb * dd, 2 * aa * cc * z + aa * dd + bb * cc - p
        return abs(g / slope / u)

    GF, GR = (true['LF'] - true['SR']) / (true['RR'] + true['DR'] * (true['LF'] - true['SR'])), (true['LR'] - true['SF']) / (true['RF'] + true['DF'] * (true['LR'] - true['SF']))
    if min(abs(v) for v in (a, c, T, 1 - a * u / P - c * u / W)) < .2:
        continue
    big, small = miss(Fraction(1, 10 ** 4)), miss(Fraction(1, 10 ** 5))
    assert small < 1e-4 and .009 < small / big < .0111, (big, small)
    worst = max(worst, abs(small / big - .01))
print(f'equations (1) to (7), (12) and (15) to (18) hold exactly at {rounds} points; what is left of (11) falls with the square, within {worst:.1e} of 1/100')
