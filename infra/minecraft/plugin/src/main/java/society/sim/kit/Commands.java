package society.sim.kit;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.TextComponent;
import net.kyori.adventure.text.event.ClickEvent;
import net.kyori.adventure.text.event.HoverEvent;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.format.TextDecoration;
import org.bukkit.Bukkit;
import org.bukkit.GameMode;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.command.TabCompleter;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerCommandPreprocessEvent;
import org.bukkit.event.player.PlayerCommandSendEvent;

/**
 * A person's slash commands (Álvaro, 2026-12-21: typing `/` showed "too many commands"): the client is told only the
 * campus's own, each menu action among them, routed as the `!` line a person could type or a click sends; any other
 * command they type is refused as unknown. Agents and the console keep every command.
 *
 * /chat chooses where what one types goes, by name or with a clickable line ([Everyone] [My team] [Ana]…), shown when
 * a person joins and on /chat alone.
 */
final class Commands implements Listener, TabCompleter {
  /** The menu's actions: the engine answers them (src/sim/people.ts), exactly as their `!` forms. */
  static final List<String> ENGINE = List.of("pay", "shop", "give", "study", "project", "startover", "restart", "goto", "role", "money", "eat", "help");
  /** What a person's client lists when they type `/`. */
  static final List<String> SHOWN = List.of("chat", "pay", "shop", "give", "study", "project", "startover", "goto", "role", "money", "eat", "msg", "tm", "all", "hud", "help");
  /**
   * Typed, they work as the listed one they stand for (/teammsg as /tm, /tell and /w as /msg, /restart as /startover:
   * the server's own /restart holds that name, so a person's client could never list it); never listed.
   */
  static final List<String> ALIASES = List.of("teammsg", "tell", "w", "restart");
  private static final List<String> AMOUNTS = List.of("1", "2", "3", "5", "10");

  private final SimKit kit;

  Commands(SimKit kit) { this.kit = kit; }

  /** A typed command's name as the allowlist reads it; "minecraft:give" stays itself, so it is not allowed. */
  static String label(String typed) {
    String w = typed.startsWith("/") ? typed.substring(1) : typed;
    int sp = w.indexOf(' ');
    return (sp < 0 ? w : w.substring(0, sp)).toLowerCase(Locale.ROOT);
  }

  static boolean allowed(String label) { return SHOWN.contains(label) || ALIASES.contains(label); }

  /** The `!` line a menu action's slash command stands for: "/pay Ana 3" is "!pay Ana 3". */
  static String engineLine(String typed) {
    String w = (typed.startsWith("/") ? typed.substring(1) : typed).strip();
    int sp = w.indexOf(' ');
    String head = (sp < 0 ? w : w.substring(0, sp)).toLowerCase(Locale.ROOT);
    return "!" + (head.equals("startover") ? "restart" : head) + (sp < 0 ? "" : w.substring(sp));
  }

  static final String UNKNOWN = "Unknown command. Yours: /chat /pay /shop /give /study /project /startover /goto /role /money /eat /msg /tm /all /hud /help (Tab completes them)";

  /** The client lists only the campus's commands for a person. */
  @EventHandler
  public void onList(PlayerCommandSendEvent e) {
    if (kit.isPerson(e.getPlayer())) e.getCommands().removeIf(c -> !SHOWN.contains(c));
  }

  /** A person's command: unknown unless it is theirs; a menu action goes to the engine as its `!` line. */
  @EventHandler(priority = EventPriority.LOWEST, ignoreCancelled = true)
  public void onCommand(PlayerCommandPreprocessEvent e) {
    Player p = e.getPlayer();
    if (!kit.isPerson(p)) return;
    String l = label(e.getMessage());
    if (!allowed(l)) {
      e.setCancelled(true);
      p.sendMessage(Component.text(UNKNOWN, NamedTextColor.RED));
    } else if (ENGINE.contains(l)) {
      e.setCancelled(true);
      kit.send(p, engineLine(e.getMessage()));
    }
  }

  // --- /chat

  /** /chat [all|team|<name>]: where what one types goes from now on; alone, the clickable line. */
  void chat(Player p, String[] args) {
    if (args.length == 0) { p.sendMessage(switchLine(p)); return; }
    String to = args[0];
    if (List.of("all", "everyone").contains(to.toLowerCase(Locale.ROOT))) {
      if (kit.talkingTo.containsKey(p.getName())) kit.endTalk(p, "/chat all");
      else kit.chat.notice(p, Component.text("You talk to everyone already", NamedTextColor.WHITE));
    } else if (to.equalsIgnoreCase("team")) {
      if (kit.state(p.getName()).team == null) kit.chat.notice(p, Component.text("You are in no team", NamedTextColor.RED));
      else kit.talk(p, SimKit.TEAM);
    } else {
      Player o = Bukkit.getPlayerExact(to);
      if (o == null || o.equals(p)) kit.chat.notice(p, Component.text("Nobody called " + to + " is here", NamedTextColor.RED));
      else if (o.getWorld() != p.getWorld() || o.getLocation().distance(p.getLocation()) > SimKit.TALK_BLOCKS)
        kit.chat.notice(p, Component.text(o.getName() + " is too far away: walk within " + (int) SimKit.TALK_BLOCKS + " blocks", NamedTextColor.RED));
      else kit.talk(p, o.getName());
    }
  }

  /** Teammates first, then everyone near enough to talk to, nearest first. */
  List<String> talkable(Player p) {
    Set<String> out = new LinkedHashSet<>(kit.state(p.getName()).mates);
    List<Player> near = new ArrayList<>();
    for (Player o : Bukkit.getOnlinePlayers())
      if (o != p && o.getWorld() == p.getWorld() && o.getGameMode() != GameMode.SPECTATOR && o.getLocation().distance(p.getLocation()) <= SimKit.TALK_BLOCKS) near.add(o);
    near.sort((a, b) -> Double.compare(a.getLocation().distance(p.getLocation()), b.getLocation().distance(p.getLocation())));
    near.forEach(o -> out.add(o.getName()));
    out.remove(p.getName());
    return new ArrayList<>(out);
  }

  /** "Chat goes to: [Everyone] [My team] [Ana] [Bruno]", the one now underlined, each a click on /chat. */
  Component switchLine(Player p) { return switchLine(kit.talkingTo.get(p.getName()), kit.state(p.getName()).team != null, talkable(p)); }

  static Component switchLine(String now, boolean team, List<String> names) {
    TextComponent.Builder out = Component.text().append(Component.text("Chat goes to: ", NamedTextColor.GRAY));
    out.append(button("Everyone", "all", null, now == null));
    if (team) out.append(Component.space()).append(button("My team", "team", SimKit.TEAM, SimKit.TEAM.equals(now)));
    for (String n : names) out.append(Component.space()).append(button(n, n, n, n.equals(now)));
    return out.build();
  }

  private static Component button(String text, String arg, String to, boolean now) {
    Component b = Component.text("[" + text + "]", ChatBar.colour(to))
      .clickEvent(ClickEvent.runCommand("/chat " + arg))
      .hoverEvent(HoverEvent.showText(Component.text(now ? "Your chat goes here now" : "Click: what you type goes to " + (to == null ? "everyone" : SimKit.TEAM.equals(to) ? "your team" : to + " only"))));
    return now ? b.decorate(TextDecoration.UNDERLINED, TextDecoration.BOLD) : b;
  }

  // --- Tab completion

  @Override
  public List<String> onTabComplete(CommandSender sender, Command command, String alias, String[] args) {
    if (!(sender instanceof Player p) || !kit.isPerson(p)) return List.of();
    String last = args.length == 0 ? "" : args[args.length - 1].toLowerCase(Locale.ROOT);
    List<String> options = switch (command.getName()) {
      case "chat" -> args.length == 1 ? concat(kit.state(p.getName()).team != null ? List.of("all", "team") : List.of("all"), talkable(p)) : List.of();
      case "pay" -> args.length == 1 ? others(p) : args.length == 2 ? AMOUNTS : List.of();
      case "give" -> args.length == 1 ? concat(kit.state(p.getName()).mates, others(p)) : List.of();
      case "goto" -> args.length == 1 ? new ArrayList<>(kit.rooms.keySet()) : List.of();
      default -> List.of();
    };
    return options.stream().distinct().filter(o -> o.toLowerCase(Locale.ROOT).startsWith(last)).toList();
  }

  private static List<String> concat(List<String> a, List<String> b) { List<String> out = new ArrayList<>(a); out.addAll(b); return out; }

  private static List<String> others(Player p) {
    return Bukkit.getOnlinePlayers().stream().filter(o -> o != p && o.getGameMode() != GameMode.SPECTATOR).map(Player::getName).sorted().toList();
  }
}
