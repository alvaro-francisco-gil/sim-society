package society.sim.kit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.TextComponent;
import net.kyori.adventure.text.event.ClickEvent;
import net.kyori.adventure.text.format.TextDecoration;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import org.junit.jupiter.api.Test;

class CommandsTest {
  @Test
  void listsOnlyTheCampusCommands() {
    for (String c : List.of("chat", "pay", "shop", "give", "study", "project", "goto", "role", "money", "eat", "msg", "tm", "all", "hud", "help"))
      assertTrue(Commands.allowed(c), c);
    for (String c : List.of("gamemode", "tp", "me", "trigger", "minecraft:give", "bukkit:help", "paper", "spawn", "seed", "list"))
      assertFalse(Commands.allowed(c), c);
    assertTrue(Commands.allowed("teammsg") && !Commands.SHOWN.contains("teammsg"), "typed, an alias works; it is never listed");
    assertTrue(Commands.ENGINE.stream().allMatch(c -> Commands.SHOWN.contains(c) || Commands.ALIASES.contains(c)), "every menu action is listed");
  }

  @Test
  void readsATypedCommandsName() {
    assertEquals("pay", Commands.label("/pay Ana 3"));
    assertEquals("hud", Commands.label("/HUD"));
    assertEquals("minecraft:give", Commands.label("/minecraft:give POWERVARO diamond"));
  }

  @Test
  void sendsAMenuActionAsItsBangLine() {
    assertEquals("!pay Ana 3", Commands.engineLine("/pay Ana 3"));
    assertEquals("!goto library", Commands.engineLine("/GOTO library"));
    assertEquals("!shop", Commands.engineLine("/shop"));
    assertEquals("!restart", Commands.engineLine("/startover"));
    assertEquals("!restart", Commands.engineLine("/restart"));
    assertTrue(Commands.allowed("restart") && !Commands.SHOWN.contains("restart"), "the server's /restart holds the name: typed, it starts over");
    assertEquals("!give Ana cobblestone 3", Commands.engineLine("/give Ana cobblestone 3"));
  }

  private static String plain(Component c) { return PlainTextComponentSerializer.plainText().serialize(c); }

  @Test
  void offersEachPlaceTheChatCanGoAsAClick() {
    Component line = Commands.switchLine("Ana", true, List.of("Ana", "Bruno"));
    assertEquals("Chat goes to: [Everyone] [My team] [Ana] [Bruno]", plain(line));
    List<Component> buttons = line.children().stream().filter(c -> c.clickEvent() != null).toList();
    assertEquals(List.of("/chat all", "/chat team", "/chat Ana", "/chat Bruno"), buttons.stream().map(b -> b.clickEvent().value()).toList());
    assertTrue(buttons.stream().allMatch(b -> b.clickEvent().action() == ClickEvent.Action.RUN_COMMAND));
    assertEquals(TextDecoration.State.TRUE, buttons.get(2).decoration(TextDecoration.UNDERLINED), "the one now is marked");
    assertEquals("Chat goes to: [Everyone]", plain(Commands.switchLine(null, false, List.of())), "no team, nobody near");
  }
}
