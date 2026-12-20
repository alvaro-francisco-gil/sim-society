package society.sim.kit;

import java.util.ArrayList;
import java.util.List;
import net.kyori.adventure.key.Key;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.TextComponent;
import net.kyori.adventure.text.format.NamedTextColor;

/**
 * The schedule panel on the left of the screen, drawn as the title of a boss bar nobody sees (Pack makes white
 * bars see-through). A boss bar's title is centred at the top of the screen; the panel moves the pen left of
 * the centre by `left` GUI pixels with space glyphs, writes each line in a font whose glyphs sit lower (line i
 * in font hud{i}), and moves the pen back, so the whole title is 0 pixels wide and stays where it is put. The
 * pen is moved by each glyph's width in the client's font: WIDTHS below.
 */
final class Panel {
  static final int LINES = 10;
  /** The first line's top, below the period's countdown bar, in GUI pixels from the top of the screen. */
  static final int TOP = 36;
  static final int LINE = 10;
  /** How far left of the screen's centre the panel starts, unless a person moves it (/hud left). */
  static final int LEFT = 230;

  /** A piece of a line: its x from the panel's left, its text (ASCII only), its colour. */
  record Seg(int x, String text, NamedTextColor colour) {}

  static String font(int line) { return "hud" + line; }

  /** Pen moves: a negative or positive advance for each power of two, in the private use area. */
  private static final int POWERS = 10;
  private static char neg(int k) { return (char) (0xF801 + k); }
  private static char pos(int k) { return (char) (0xF821 + k); }

  /** The font of line i: the client's ASCII glyphs, lower on the screen, and the pen moves. */
  static String fontJson(int line) {
    StringBuilder adv = new StringBuilder("\" \":4");
    for (int k = 0; k < POWERS; k++) adv.append(String.format(",\"\\u%04X\":%d,\"\\u%04X\":%d", (int) neg(k), -(1 << k), (int) pos(k), 1 << k));
    StringBuilder rows = new StringBuilder();
    for (int r = 0; r < 16; r++) {
      if (r > 0) rows.append(',');
      rows.append('"');
      for (int c = 0; c < 16; c++) {
        int cp = r * 16 + c;
        // The rows of ASCII in ascii.png; a space is a pen move (above), the rest of the texture is not used.
        if (cp > 0x20 && cp < 0x7F) rows.append(cp == '"' ? "\\\"" : cp == '\\' ? "\\\\" : String.valueOf((char) cp));
        else rows.append("\\u0000");
      }
      rows.append('"');
    }
    int ascent = 7 - TOP - LINE * line;
    return "{\"providers\":[{\"type\":\"space\",\"advances\":{" + adv + "}},"
      + "{\"type\":\"bitmap\",\"file\":\"minecraft:font/ascii.png\",\"ascent\":" + ascent + ",\"height\":8,\"chars\":[" + rows + "]}]}";
  }

  /** How far the pen moves for each ASCII character in the client's default font (glyph width + 1). */
  static int width(char c) {
    return switch (c) {
      case ' ' -> 4;
      case '!', ',', '.', ':', ';', '|', 'i', '\'' -> 2;
      case 'l', '`' -> 3;
      case 'I', '[', ']', 't', '"' -> 4;
      case '(', ')', '<', '>', '{', '}', 'f', 'k', '*' -> 5;
      case '@', '~' -> 7;
      default -> 6;
    };
  }

  static int width(String s) { int w = 0; for (char c : s.toCharArray()) w += width(c); return w; }

  /** Only what the panel's fonts draw: ASCII, with a few common letters and marks put plainly. */
  static String ascii(String s) {
    StringBuilder out = new StringBuilder();
    for (char c : s.toCharArray()) {
      if (c >= 0x20 && c < 0x7F) out.append(c);
      else if (c == '…') out.append("...");
      else if (c == '·' || c == '–' || c == '—') out.append('-');
      else if ("áàâä".indexOf(c) >= 0) out.append('a');
      else if ("éèêë".indexOf(c) >= 0) out.append('e');
      else if ("íìîï".indexOf(c) >= 0) out.append('i');
      else if ("óòôö".indexOf(c) >= 0) out.append('o');
      else if ("úùûü".indexOf(c) >= 0) out.append('u');
      else if (c == 'ñ') out.append('n');
    }
    return out.toString();
  }

  /** The pen moved by n pixels (either way), in a font that has the moves. */
  static Component move(int n, Key font) {
    StringBuilder s = new StringBuilder();
    char[] way = new char[POWERS];
    for (int k = 0; k < POWERS; k++) way[k] = n < 0 ? neg(k) : pos(k);
    int left = Math.abs(n);
    for (int k = POWERS - 1; k >= 0; k--) while (left >= (1 << k)) { s.append(way[k]); left -= 1 << k; }
    return Component.text(s.toString()).font(font);
  }

  /** The panel's lines as one boss bar title, `left` pixels left of the centre, 0 pixels wide in all. */
  static Component render(List<List<Seg>> lines, int left) {
    Key first = Key.key("simkit", font(0));
    TextComponent.Builder out = Component.text().append(move(-left, first));
    for (int i = 0; i < Math.min(lines.size(), LINES); i++) {
      Key font = Key.key("simkit", font(i));
      int pen = 0;
      for (Seg s : lines.get(i)) {
        String text = ascii(s.text());
        if (s.x() != pen) out.append(move(s.x() - pen, font));
        out.append(Component.text(text, s.colour()).font(font));
        pen = s.x() + width(text);
      }
      if (pen != 0) out.append(move(-pen, font));
    }
    return out.append(move(left, first)).build();
  }

  static List<Seg> line(Seg... segs) { return new ArrayList<>(List.of(segs)); }
}
