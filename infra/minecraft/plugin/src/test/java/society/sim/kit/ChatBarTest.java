package society.sim.kit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.google.gson.JsonParser;
import java.util.ArrayList;
import java.util.List;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.TextComponent;
import net.kyori.adventure.text.format.NamedTextColor;
import org.junit.jupiter.api.Test;

class ChatBarTest {
  record Glyph(boolean chatFont, int x, char c) {}

  /** The action bar as the client draws it: pen moves shift x, other characters are drawn and advance it. */
  static List<Glyph> draw(Component c, int[] pen) {
    List<Glyph> out = new ArrayList<>();
    if (c instanceof TextComponent t) {
      boolean chat = c.font() != null && c.font().value().equals(Panel.CHAT_FONT);
      for (char ch : t.content().toCharArray()) {
        if (ch >= 0xF801 && ch < 0xF801 + 10) pen[0] -= 1 << (ch - 0xF801);
        else if (ch >= 0xF821 && ch < 0xF821 + 10) pen[0] += 1 << (ch - 0xF821);
        else { out.add(new Glyph(chat, pen[0], ch)); pen[0] += Panel.width(ch); }
      }
    }
    for (Component child : c.children()) out.addAll(draw(child, pen));
    return out;
  }

  @Test
  void saysWhereTheChatGoesInItsColour() {
    assertEquals("Chat: everyone", ChatBar.words(null));
    assertEquals("Chat: my team", ChatBar.words(SimKit.TEAM));
    assertEquals("Chat: Ana", ChatBar.words("Ana"));
    assertEquals(NamedTextColor.WHITE, ChatBar.colour(null));
    assertEquals(NamedTextColor.GREEN, ChatBar.colour(SimKit.TEAM));
    assertEquals(NamedTextColor.LIGHT_PURPLE, ChatBar.colour("Ana"));
  }

  @Test
  void drawsTheLabelAtTheLeftInTheChatFontAndTheNoticeCentredZeroWideInAll() {
    Component bar = ChatBar.packed("Chat: my team", NamedTextColor.GREEN, -335, Component.text("Screen shown"));
    int[] pen = {0};
    List<Glyph> gs = draw(bar, pen);
    assertEquals(0, pen[0], "the client's centring moves nothing");
    Glyph first = gs.get(0);
    assertTrue(first.chatFont());
    assertEquals(-335, first.x());
    assertEquals('C', first.c());
    List<Glyph> notice = gs.stream().filter(g -> !g.chatFont()).toList();
    int w = Panel.width("Screen shown");
    assertEquals(-w / 2, notice.get(0).x(), "the notice centred as before");
    StringBuilder s = new StringBuilder();
    notice.forEach(g -> s.append(g.c()));
    assertEquals("Screen shown", s.toString());
  }

  @Test
  void drawsNothingButTheNoticeWithTheScreenHidden() {
    int[] pen = {0};
    List<Glyph> gs = draw(ChatBar.packed(null, NamedTextColor.WHITE, -205, Component.text("hi")), pen);
    assertEquals(0, pen[0]);
    assertTrue(gs.stream().noneMatch(Glyph::chatFont));
  }

  @Test
  void putsTheChatFontBetweenTheChatLinesAndTheBoxOneTypesIn() {
    int ascent = JsonParser.parseString(Panel.chatFontJson()).getAsJsonObject().getAsJsonArray("providers").get(1).getAsJsonObject().get("ascent").getAsInt();
    int top = -72 + 7 - ascent; // the action bar's text is drawn 72 pixels above the bottom
    assertTrue(top >= -40 && top + 8 <= -14, "between the chat's lines (40 px up) and the box (14 px up): " + top);
  }
}
