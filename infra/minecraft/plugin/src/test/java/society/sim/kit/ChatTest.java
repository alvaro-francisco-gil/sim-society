package society.sim.kit;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.List;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.format.TextDecoration;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import org.junit.jupiter.api.Test;

class ChatTest {
  private static String plain(Component c) { return PlainTextComponentSerializer.plainText().serialize(c); }

  @Test
  void tellsWhoSpeaksToTheReader() {
    List<String> leads = List.of("Tomas"), mates = List.of("Ana", "Tomas");
    assertEquals(Chat.Kind.OWN, Chat.kind("Me", "Me", leads, mates));
    assertEquals(Chat.Kind.LEAD, Chat.kind("Me", "Tomas", leads, mates), "the teacher is the teacher, in a team or not");
    assertEquals(Chat.Kind.TEAM, Chat.kind("Me", "Ana", leads, mates));
    assertEquals(Chat.Kind.OTHER, Chat.kind("Me", "Carla", leads, mates));
    assertEquals(Chat.Kind.OTHER, Chat.kind("Me", "Ana", leads, List.of()), "no project, no team tag");
  }

  @Test
  void colouresAndTagsEachLine() {
    Component t = Chat.line(Chat.Kind.LEAD, "Tomas", "hello", "teacher");
    assertEquals("[Teacher] Tomas: hello", plain(t));
    assertEquals(NamedTextColor.GOLD, t.color());
    assertEquals("[Team] Ana: hi", plain(Chat.line(Chat.Kind.TEAM, "Ana", "hi", "teacher")));
    assertEquals(NamedTextColor.GREEN, Chat.line(Chat.Kind.TEAM, "Ana", "hi", "teacher").color());
    assertEquals("Carla: yo", plain(Chat.line(Chat.Kind.OTHER, "Carla", "yo", "teacher")));
    assertEquals(NamedTextColor.GRAY, Chat.line(Chat.Kind.OWN, "Me", "ok", "teacher").color());
    Component w = Chat.whisper("Bruno", null, "psst");
    assertEquals("[Whisper] Bruno → you: psst", plain(w));
    assertEquals(NamedTextColor.LIGHT_PURPLE, w.color());
    assertEquals(TextDecoration.State.TRUE, w.decoration(TextDecoration.ITALIC));
    assertEquals("[Whisper] you → Ana: psst", plain(Chat.whisper("Me", "Ana", "psst")));
  }

  @Test
  void routesALineByWhomThePersonTalksTo() {
    assertEquals(Chat.Route.PUBLIC, Chat.route("hi", null, true));
    assertEquals(Chat.Route.HELD, Chat.route("hi", null, false), "a public line the rules refuse is held back");
    assertEquals(Chat.Route.WHISPER, Chat.route("hi", "Ana", false));
    assertEquals(Chat.Route.TEAM, Chat.route("hi", SimKit.TEAM, false), "to the team, even when a public line would not be heard");
    assertEquals(Chat.Route.PUBLIC, Chat.route("!money", SimKit.TEAM, true), "a command still goes to the engine");
    assertEquals(Chat.Route.TEAM, Chat.route("@team on my way", "Ana", true), "@team goes to the team once, wherever the chat goes");
    assertEquals(Chat.Route.TEAM, Chat.route("@TEAM hi", null, false));
    assertEquals(Chat.Route.PUBLIC, Chat.route("@team ", null, true), "nothing to say: an ordinary line");
    assertEquals("my team", SimKit.talkWords(SimKit.TEAM));
    assertEquals("Ana", SimKit.talkWords("Ana"));
  }

  @Test
  void showsATeamLineInTheTeamGreen() {
    assertEquals("[Team] you: on my way", plain(Chat.team(null, "on my way")));
    assertEquals("[Team] POWERVARO: on my way", plain(Chat.team("POWERVARO", "on my way")));
    assertEquals(NamedTextColor.GREEN, Chat.team(null, "x").color());
  }

  @Test
  void namesTheLeadOverTheirHead() {
    assertEquals("Prof.", Chat.nameTag("teacher"));
    assertEquals("Mayor", Chat.nameTag("mayor"));
  }

  @Test
  void minecraftsTeamMessageCommandsAreTeamTalk() {
    org.junit.jupiter.api.Assertions.assertTrue(Chat.isTeamCommand("teammsg"));
    org.junit.jupiter.api.Assertions.assertTrue(Chat.isTeamCommand("minecraft:tm"));
    org.junit.jupiter.api.Assertions.assertFalse(Chat.isTeamCommand("msg"));
  }
}
