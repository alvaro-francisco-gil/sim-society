package society.sim.kit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.util.ArrayList;
import java.util.List;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.TextComponent;
import net.kyori.adventure.text.format.NamedTextColor;
import org.junit.jupiter.api.Test;

class PanelTest {
  /** A glyph as the client draws it: its line (from its font), its x from the screen's centre, the character. */
  record Glyph(int line, int x, char c) {}

  /** Walks a rendered title as the client would: pen moves shift x, every other character is drawn and advances it. */
  static List<Glyph> draw(Component c, int[] pen) {
    List<Glyph> out = new ArrayList<>();
    if (c instanceof TextComponent t) {
      int line = c.font() == null ? -1 : Integer.parseInt(c.font().value().substring(3));
      for (char ch : t.content().toCharArray()) {
        if (ch >= 0xF801 && ch < 0xF801 + 10) pen[0] -= 1 << (ch - 0xF801);
        else if (ch >= 0xF821 && ch < 0xF821 + 10) pen[0] += 1 << (ch - 0xF821);
        else { out.add(new Glyph(line, pen[0], ch)); pen[0] += Panel.width(ch); }
      }
    }
    for (Component child : c.children()) out.addAll(draw(child, pen));
    return out;
  }

  static String text(List<Glyph> gs, int line) {
    StringBuilder s = new StringBuilder();
    for (Glyph g : gs) if (g.line() == line) s.append(g.c());
    return s.toString();
  }

  private static final Panel.Block SCHEDULE = new Panel.Block(List.of(
    Panel.line(new Panel.Seg(0, "Day 2", NamedTextColor.GOLD)),
    Panel.line(new Panel.Seg(0, ">", NamedTextColor.YELLOW), new Panel.Seg(8, "Class", NamedTextColor.YELLOW), new Panel.Seg(62, "Classroom 1", NamedTextColor.AQUA))),
    -335, false);
  private static final Panel.Block PROFILE = new Panel.Block(List.of(
    Panel.line(new Panel.Seg(0, "POWERVARO", NamedTextColor.GOLD)),
    Panel.line(new Panel.Seg(0, "Coins: ", NamedTextColor.GRAY), new Panel.Seg(Panel.width("Coins: "), "7 coins", NamedTextColor.GOLD)),
    Panel.line(new Panel.Seg(0, "You are in: ", NamedTextColor.GRAY), new Panel.Seg(Panel.width("You are in: "), "Dorm 5", NamedTextColor.WHITE))),
    335, true);

  @Test
  void theScheduleStartsAtItsLeftEdgeAndTheProfileEndsAtItsRightEdge() {
    int[] pen = {0};
    List<Glyph> gs = draw(Panel.render(SCHEDULE, PROFILE), pen);
    assertEquals(0, pen[0], "the title is 0 pixels wide, so the client's centring leaves it where it is put");
    for (int line = 0; line < 2; line++) {
      int l = line;
      assertEquals(-335, gs.stream().filter(g -> g.line() == l && g.x() < 0).mapToInt(Glyph::x).min().orElseThrow());
    }
    for (int line = 0; line < 3; line++) {
      int l = line;
      Glyph last = gs.stream().filter(g -> g.line() == l && g.x() > 0).reduce((a, b) -> b).orElseThrow();
      assertEquals(335, last.x() + Panel.width(last.c()), "line " + line + " of the profile ends at the right edge");
    }
    assertEquals("Day 2", text(gs, 0).substring(0, 5));
    assertTrue(text(gs, 1).startsWith(">ClassClassroom 1"));
    Glyph room = gs.stream().filter(g -> g.line() == 1 && g.c() == 'C').skip(1).findFirst().orElseThrow();
    assertEquals(-335 + 62, room.x(), "a piece starts at its x from the line's start");
  }

  @Test
  void aLineIsAsWideAsItsGlyphs() {
    assertEquals(6 + 6 + 3 + 3 + 2 + 4, Panel.width("Hall: "));
    assertEquals(Panel.width("Coins: ") + Panel.width("7 coins"), Panel.width(PROFILE.lines().get(1)));
    assertEquals(Panel.width("Dorm 5"), Panel.width(Panel.line(new Panel.Seg(0, "Dörm 5", NamedTextColor.WHITE))));
  }

  @Test
  void eachLinesFontSitsOneLineLowerFromTheTop() {
    for (int i = 0; i < Panel.LINES; i++) {
      JsonObject font = JsonParser.parseString(Panel.fontJson(i)).getAsJsonObject();
      JsonObject bitmap = font.getAsJsonArray("providers").get(1).getAsJsonObject();
      int ascent = bitmap.get("ascent").getAsInt();
      assertEquals(7 - Panel.TOP - Panel.LINE * i, ascent);
      assertTrue(ascent <= bitmap.get("height").getAsInt(), "the client refuses a font whose ascent is above its height");
      JsonObject adv = font.getAsJsonArray("providers").get(0).getAsJsonObject().getAsJsonObject("advances");
      assertEquals(-512, adv.get("\uF80A").getAsInt());
      assertEquals(512, adv.get("\uF82A").getAsInt());
    }
  }

  @Test
  void theDefaultsKeepBothPanelsOnCommonScreens() {
    // The GUI scale on auto is the largest that leaves the GUI at least 320x240 pixels.
    for (int[] screen : new int[][] {{1280, 720}, {1366, 768}, {1920, 1080}, {2560, 1440}, {3840, 2160}, {3416, 1390}}) {
      int scale = Math.min(screen[0] / 320, screen[1] / 240), half = screen[0] / scale / 2;
      assertTrue(Panel.LEFT < half && Panel.RIGHT < half, screen[0] + "x" + screen[1]);
    }
  }
}
