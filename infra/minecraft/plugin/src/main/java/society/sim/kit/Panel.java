package society.sim.kit;

import java.util.ArrayList;
import java.util.List;
import net.kyori.adventure.key.Key;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.TextComponent;
import net.kyori.adventure.text.format.NamedTextColor;

/**
 * The screen's two panels, the schedule in the top-left corner and the profile in the top-right one, drawn as the
 * title of a boss bar nobody sees (Pack makes white bars see-through). A boss bar's title is centred at the top of
 * the screen; the pen moves from the centre with space glyphs to where a line starts, writes it in a font whose
 * glyphs sit lower (line i in font hud{i}), and moves on, then back to the centre, so the whole title is 0 pixels
 * wide and stays where it is put. The server cannot know how wide a person's screen is, so each corner is a
 * distance from the centre that the person sets (/hud left, /hud right). The pen is moved by each glyph's width in
 * the client's font: width() below.
 */
final class Panel {
  static final int LINES = 10;
  /** The first line's top, in GUI pixels from the top of the screen: the panels sit at the sides, clear of the centred bars. */
  static final int TOP = 2;
  static final int LINE = 10;
  /**
   * How far from the screen's centre the schedule's left edge and the profile's right edge are, unless a person moves
   * them (/hud left, /hud right). Half the GUI's width is 213 to 240 pixels on common screens with the GUI scale on
   * auto (1280x720, 1920x1080, 2560x1440, 3840x2160), so 205 keeps both panels on every one of them, near the edge.
   */
  static final int LEFT = 205;
  static final int RIGHT = 205;

  /** A piece of a line: its x from the line's start, its text (ASCII only), its colour. */
  record Seg(int x, String text, NamedTextColor colour) {}

  /** Lines in a corner: left-aligned from x (pixels from the centre, negative to the left), or right-aligned to it. */
  record Block(List<List<Seg>> lines, int x, boolean right) {}

  static String font(int line) { return "hud" + line; }

  /** Pen moves: a negative or positive advance for each power of two, in the private use area. */
  private static final int POWERS = 10;
  private static char neg(int k) { return (char) (0xF801 + k); }
  private static char pos(int k) { return (char) (0xF821 + k); }

  /** The font of line i: the client's ASCII glyphs, lower on the screen, and the pen moves. */
  static String fontJson(int line) { return fontAt(7 - TOP - LINE * line); }

  /**
   * The chat label's font (ChatBar): drawn on the action bar, whose text the client puts 72 GUI pixels above the
   * screen's bottom, it sits CHAT_DROP pixels lower, in the gap between the chat's lines (which end 40 pixels above the
   * bottom) and the box one types in (14 pixels above it), whatever the screen's height.
   */
  static final String CHAT_FONT = "chat";
  static final int CHAT_DROP = 42;
  static String chatFontJson() { return fontAt(7 - CHAT_DROP); }

  /** The client's ASCII glyphs `ascent` pixels above where a line's text is drawn (negative: below), and the pen moves. */
  static String fontAt(int ascent) {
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

  /** How wide a line is drawn: from its start to the end of its last piece. */
  static int width(List<Seg> line) {
    int w = 0;
    for (Seg s : line) w = Math.max(w, s.x() + width(ascii(s.text())));
    return w;
  }

  /** The blocks' lines as one boss bar title, 0 pixels wide in all. */
  static Component render(Block... blocks) {
    TextComponent.Builder out = Component.text();
    int pen = 0;
    for (Block b : blocks)
      for (int i = 0; i < Math.min(b.lines().size(), LINES); i++) {
        Key font = Key.key("simkit", font(i));
        List<Seg> line = b.lines().get(i);
        int start = b.right() ? b.x() - width(line) : b.x();
        for (Seg s : line) {
          String text = ascii(s.text());
          if (text.isEmpty()) continue;
          if (start + s.x() != pen) out.append(move(start + s.x() - pen, font));
          out.append(Component.text(text, s.colour()).font(font));
          pen = start + s.x() + width(text);
        }
      }
    if (pen != 0) out.append(move(-pen, Key.key("simkit", font(0))));
    return out.build();
  }

  static List<Seg> line(Seg... segs) { return new ArrayList<>(List.of(segs)); }
}
