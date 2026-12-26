# Rysuje ikonę i ekran startowy Pingu do app/assets (pip install cairosvg; uruchom z folderu app/assets).
# Potem: npm --prefix app run icons
import cairosvg
BG = "#0f766e"
# Pingwin w środku płótna 1024 (mieści się w bezpiecznej strefie ikon adaptacyjnych ~66%)
penguin = '''
<g transform="translate(512 560)">
  <!-- fale radaru -->
  <g fill="none" stroke="#a7f3d0" stroke-linecap="round" stroke-width="30">
    <path d="M 120 -250 A 120 120 0 0 1 240 -130" opacity="0.95"/>
    <path d="M 120 -330 A 200 200 0 0 1 320 -130" opacity="0.6"/>
  </g>
  <!-- ciało -->
  <ellipse cx="0" cy="0" rx="190" ry="230" fill="#0b1324"/>
  <!-- brzuch i twarz -->
  <ellipse cx="0" cy="55" rx="128" ry="165" fill="#f8fafc"/>
  <ellipse cx="-58" cy="-95" rx="62" ry="58" fill="#f8fafc"/>
  <ellipse cx="58" cy="-95" rx="62" ry="58" fill="#f8fafc"/>
  <!-- oczy -->
  <circle cx="-55" cy="-95" r="24" fill="#0b1324"/>
  <circle cx="55" cy="-95" r="24" fill="#0b1324"/>
  <circle cx="-47" cy="-104" r="8" fill="#ffffff"/>
  <circle cx="63" cy="-104" r="8" fill="#ffffff"/>
  <!-- dziób -->
  <path d="M -38 -40 Q 0 -62 38 -40 Q 0 5 -38 -40 Z" fill="#f59e0b"/>
  <!-- stopy -->
  <ellipse cx="-70" cy="228" rx="58" ry="24" fill="#f59e0b"/>
  <ellipse cx="70" cy="228" rx="58" ry="24" fill="#f59e0b"/>
</g>'''
def svg(bg=None, scale=1.0):
    b = f'<rect width="1024" height="1024" fill="{bg}"/>' if bg else ''
    inner = penguin if scale == 1.0 else f'<g transform="translate(512 512) scale({scale}) translate(-512 -512)">{penguin}</g>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">{b}{inner}</svg>'
cairosvg.svg2png(bytestring=svg(None, 0.78).encode(), write_to="icon-foreground.png")
cairosvg.svg2png(bytestring=f'<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="{BG}"/></svg>'.encode(), write_to="icon-background.png")
cairosvg.svg2png(bytestring=svg(BG, 0.92).encode(), write_to="icon-only.png")
def splash(bg):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="2732" height="2732"><rect width="2732" height="2732" fill="{bg}"/><g transform="translate(854 854) scale(1)">{svg(None,0.9)[svg(None,0.9).index(">")+1:-6]}</g></svg>'
cairosvg.svg2png(bytestring=splash(BG).encode(), write_to="splash.png")
cairosvg.svg2png(bytestring=splash("#042f2e").encode(), write_to="splash-dark.png")
print("ok")
