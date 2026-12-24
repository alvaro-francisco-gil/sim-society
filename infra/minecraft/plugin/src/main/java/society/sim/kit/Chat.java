package society.sim.kit;

import io.papermc.paper.event.player.AsyncChatEvent;
import java.util.Collection;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import net.kyori.adventure.audience.Audience;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.format.TextDecoration;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import org.bukkit.Bukkit;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerCommandPreprocessEvent;

/**
 * Chat as a person reads it, coloured and tagged by who speaks to them: the teacher (the run's lead role) gold, a
 * teammate green, anyone else white, a whisper light purple, their own lines grey (Álvaro, 2026-12-21: "for a human
 * is difficult to understand"). Only people's screens change: the agents' clients get the server's chat as before,
 * so what an agent hears and what the run logs stay the same.
 */
final class Chat implements Listener {
  enum Kind { OWN, LEAD, TEAM, OTHER }

  private final SimKit kit;

  Chat(SimKit kit) { this.kit = kit; }

  /** Who a speaker is to the person reading: themselves, the lead, a teammate, or anyone else. */
  static Kind kind(String reader, String speaker, Collection<String> leads, Collection<String> mates) {
    if (speaker.equals(reader)) return Kind.OWN;
    if (leads.contains(speaker)) return Kind.LEAD;
    if (mates.contains(speaker)) return Kind.TEAM;
    return Kind.OTHER;
  }

  /** "teacher" as the tag over a name and in chat: "Prof." and "[Teacher]"; another lead role as itself. */
  static String title(String role) {
    return role.isEmpty() ? role : role.substring(0, 1).toUpperCase(Locale.ROOT) + role.substring(1);
  }

  static String nameTag(String role) { return role.equals("teacher") || role.equals("professor") ? "Prof." : title(role); }

  /** A public line as the reader sees it. */
  static Component line(Kind k, String speaker, String text, String leadRole) {
    return switch (k) {
      case OWN -> Component.text(speaker + ": " + text, NamedTextColor.GRAY);
      case LEAD -> Component.text("[" + title(leadRole) + "] " + speaker + ": " + text, NamedTextColor.GOLD);
      case TEAM -> Component.text("[Team] " + speaker + ": " + text, NamedTextColor.GREEN);
      case OTHER -> Component.text(speaker + ": " + text, NamedTextColor.WHITE);
    };
  }

  /** A whisper as its reader sees it, or (to = null) as the person who sent it sees it. */
  static Component whisper(String from, String to, String text) {
    String head = to == null ? "[Whisper] " + from + " → you: " : "[Whisper] you → " + to + ": ";
    return Component.text(head + text, to == null ? NamedTextColor.LIGHT_PURPLE : NamedTextColor.GRAY).decorate(TextDecoration.ITALIC);
  }

  /** What happens to a person's chat line: it goes to everyone, as a whisper to whom they talk to, or is held back. */
  enum Route { PUBLIC, WHISPER, TEAM, HELD }

  /** A line starting "@team " goes to the team once, wherever the person's chat goes otherwise. */
  static final String TEAM_ONCE = "@team ";

  static boolean teamOnce(String text) { return text.regionMatches(true, 0, TEAM_ONCE, 0, TEAM_ONCE.length()) && !text.substring(TEAM_ONCE.length()).isBlank(); }

  static Route route(String text, String talkingTo, boolean mayAddressAll) {
    if (text.startsWith("!")) return Route.PUBLIC; // a command, for the engine (src/sim/people.ts)
    if (teamOnce(text)) return Route.TEAM;
    if (SimKit.TEAM.equals(talkingTo)) return Route.TEAM;
    if (talkingTo != null) return Route.WHISPER;
    return mayAddressAll ? Route.PUBLIC : Route.HELD;
  }

  /**
   * A person's own line first: talking to one person, it goes as `/msg <them> <line>` would; one the rules would
   * refuse is held back from everyone's chat and handed to the engine as `!say`, which refuses and logs it as it
   * would a heard one (so a person's chat shows what the agents heard).
   */
  @EventHandler(priority = EventPriority.LOWEST, ignoreCancelled = true)
  public void onOwnLine(AsyncChatEvent e) {
    Player p = e.getPlayer();
    if (!kit.isPerson(p)) return;
    String text = PlainTextComponentSerializer.plainText().serialize(e.message()), to = kit.talkingTo.get(p.getName());
    if (kit.exams.on) { // a "!" line too: the engine answers it, and nobody reads it
      e.setCancelled(true);
      if (text.startsWith("!")) kit.outbox.add(p.getName() + " " + text); else heldInExam(p, text);
      return;
    }
    Route r = route(text, to, kit.state(p.getName()).say);
    if (r == Route.PUBLIC) return;
    e.setCancelled(true);
    if (r == Route.HELD) { kit.outbox.add(p.getName() + " !say " + text); return; }
    if (r == Route.TEAM) {
      if (teamOnce(text) && kit.state(p.getName()).team == null) { kit.chat.notice(p, Component.text("You are in no team", NamedTextColor.RED)); return; }
      String line = teamOnce(text) ? text.substring(TEAM_ONCE.length()).strip() : text;
      Bukkit.getScheduler().runTask(kit, () -> toTeam(p, line));
      return;
    }
    Bukkit.getScheduler().runTask(kit, () -> whisperTo(p, to, text));
  }

  /** A team line as its reader sees it, or (from = null) as the person who sent it sees it. */
  static Component team(String from, String text) {
    return Component.text("[Team] " + (from == null ? "you" : from) + ": " + text, NamedTextColor.GREEN);
  }

  /**
   * A line to one's whole team: teammates who are people read it here; the engine whispers it to each teammate that is
   * an agent, through the rules as any whisper (`!team`, src/sim/people.ts), and says who did not hear it.
   */
  private void toTeam(Player p, String text) {
    p.sendMessage(team(null, text));
    for (String m : kit.state(p.getName()).mates) {
      Player o = Bukkit.getPlayerExact(m);
      if (o != null && kit.isPerson(o)) o.sendMessage(team(p.getName(), text));
    }
    kit.outbox.add(p.getName() + " !team " + text);
  }

  /** A whisper from a person: to another person, coloured for both; to an agent, the server's /msg, as typed. */
  private void whisperTo(Player p, String to, String text) {
    Player o = Bukkit.getPlayerExact(to);
    if (o == null) { kit.endTalk(p, to + " left"); return; }
    if (kit.isPerson(o)) {
      o.sendMessage(whisper(p.getName(), null, text));
      p.sendMessage(whisper(p.getName(), to, text));
    } else p.performCommand("msg " + to + " " + text);
  }

  /** The vanilla line goes to everyone else; each person gets it coloured, instead. */
  @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true)
  public void onChat(AsyncChatEvent e) {
    String from = e.getPlayer().getName(), text = PlainTextComponentSerializer.plainText().serialize(e.message());
    Set<String> leads = Set.copyOf(kit.leads);
    for (Iterator<Audience> it = e.viewers().iterator(); it.hasNext(); ) {
      if (!(it.next() instanceof Player p) || !kit.isPerson(p)) continue;
      it.remove();
      p.sendMessage(line(kind(p.getName(), from, leads, kit.state(p.getName()).mates), from, text, kit.leadRole));
    }
  }

  /** Minecraft's own /tm (or /teammsg) goes to the person's project team, as /chat team does. */
  static boolean isTeamCommand(String word) {
    return List.of("teammsg", "tm").contains(word.replaceFirst("^minecraft:", "").toLowerCase(Locale.ROOT));
  }

  /** During an exam a person's line reaches nobody, people included: the engine refuses it, says why and logs it. */
  private void heldInExam(Player p, String text) { if (!text.isBlank()) kit.outbox.add(p.getName() + " !say " + text.strip()); }

  /** "/msg Ana hello" (or /tell, /w) to a person: the person gets it coloured. A whisper to an agent goes as before. */
  @EventHandler(priority = EventPriority.HIGHEST, ignoreCancelled = true)
  public void onCommand(PlayerCommandPreprocessEvent e) {
    String[] t = e.getMessage().substring(1).split(" ", 2);
    if (isTeamCommand(t[0]) && kit.isPerson(e.getPlayer())) {
      e.setCancelled(true);
      if (kit.exams.on) heldInExam(e.getPlayer(), t.length > 1 ? t[1] : "");
      else if (t.length > 1 && !t[1].isBlank()) toTeam(e.getPlayer(), t[1].strip());
      return;
    }
    String[] w = e.getMessage().substring(1).split(" ", 3);
    if (w.length < 3 || !List.of("msg", "tell", "w").contains(w[0].replaceFirst("^minecraft:", "").toLowerCase(Locale.ROOT))) return;
    if (kit.exams.on && kit.isPerson(e.getPlayer())) { e.setCancelled(true); heldInExam(e.getPlayer(), w[2]); return; }
    Player to = Bukkit.getPlayerExact(w[1]);
    if (to == null || !kit.isPerson(to) || to.equals(e.getPlayer())) return;
    e.setCancelled(true);
    to.sendMessage(whisper(e.getPlayer().getName(), null, w[2]));
    if (kit.isPerson(e.getPlayer())) e.getPlayer().sendMessage(whisper(e.getPlayer().getName(), to.getName(), w[2]));
  }
}
