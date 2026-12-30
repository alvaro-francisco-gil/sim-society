package society.sim.kit;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentLinkedQueue;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.World;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.command.ConsoleCommandSender;
import org.bukkit.command.RemoteConsoleCommandSender;
import org.bukkit.entity.Player;
import org.bukkit.plugin.java.JavaPlugin;

/**
 * The student kit (docs/playing-the-features.md): items, menus, a sidebar, a boss bar and labels for the people
 * in a sim-society run. It knows nothing of the run's rules. The engine tells it who the people are and what to
 * show (`/simkit ...` over RCON), and a click never acts on the world: it becomes the `!` command a person could
 * type, queued until the engine collects it (`/simkit poll`) and handles it as it handles a typed one
 * (src/sim/people.ts). Agents never get the kit and never see its labels.
 */
public final class SimKit extends JavaPlugin {
  record Room(String name, Location entry, String storey) {}
  record Slot(String name, int seconds, String room) {}
  record Period(String name, int seconds, long startMillis, String title, String subtitle, Integer day) {}
  /** The passing bell rang for the next period, which starts `seconds` after startMillis. */
  record Bell(String next, int seconds, long startMillis) {}
  /** What the engine last said about a person. */
  static final class State {
    String coins = "-", role = "-", period = "-", room = "-", target;
    /** Whether a public line of theirs would be heard now. */
    boolean say = true;
    /** A team project (src/sim/project.ts): the team, its room, its quest ("Quest 3 of 7: a shield"), the book's page, the teammates. */
    String team, teamRoom, quest;
    List<String> project = List.of(), mates = List.of();
    /** The meal is theirs to take here and now (src/sim/hunger.ts): the book shows "Take a meal". */
    boolean meal;
  }

  final Set<String> people = new LinkedHashSet<>();
  final Map<String, Room> rooms = new LinkedHashMap<>();
  final Map<String, Integer> shop = new LinkedHashMap<>();
  final List<Slot> timetable = new ArrayList<>();
  /** The presentation day's stops, in order. */
  final List<String> tour = new ArrayList<>();
  /** The way to each person's compass target, block cells in order, drawn while they hold the compass. */
  final Map<String, List<int[]>> trails = new HashMap<>();
  final Map<String, State> states = new HashMap<>();
  /** Lines `<name> <!command>` waiting for the engine. */
  final ConcurrentLinkedQueue<String> outbox = new ConcurrentLinkedQueue<>();
  String currency = "coins";
  double radius = 6;
  /** "Where is…" moves a person into the room at once (the scenario's travel), instead of pointing the compass. */
  boolean teleport;
  Period period;
  Bell bell;
  /** Who holds the run's lead role, and its name: their name tag and their lines in chat, for people (Chat). */
  final Set<String> leads = java.util.concurrent.ConcurrentHashMap.newKeySet();
  String leadRole = "teacher";
  /** Each person talking to one other only: what they type goes to them as a whisper (Chat). */
  final Map<String, String> talkingTo = new java.util.concurrent.ConcurrentHashMap<>();
  /** Who logs in under which UUID, for a role's skin (src/world/minecraft/skins.ts). */
  final Map<String, java.util.UUID> profiles = new java.util.concurrent.ConcurrentHashMap<>();
  /** Where the run's skin pictures are: SIM_HOME/skins, mounted by compose.yml. */
  static final java.nio.file.Path SKINS = java.nio.file.Path.of(System.getenv().getOrDefault("SIMKIT_SKINS", "/skins"));
  /** Farther than this, a talk to one person ends. */
  static final double TALK_BLOCKS = 16;

  Hud hud;
  Menus menus;
  ChatBar chat;
  Commands commands;
  Food food;
  private Herds herds;
  Grounds grounds;
  final Exams exams = new Exams(this);
  Pack pack;
  /** The pack is served: people are asked to take it, and the panel is drawn for those who did. */
  boolean packServed;

  @Override
  public void onEnable() {
    pack = new Pack();
    packServed = pack.serve();
    if (!packServed) getLogger().warning("could not serve the resource pack on port " + Pack.PORT + ": no schedule panel, the sidebar shows the period");
    hud = new Hud(this);
    menus = new Menus(this);
    getServer().getPluginManager().registerEvents(menus, this);
    getServer().getPluginManager().registerEvents(hud, this);
    getServer().getPluginManager().registerEvents(new Chat(this), this);
    chat = new ChatBar(this);
    commands = new Commands(this);
    getServer().getPluginManager().registerEvents(chat, this);
    getServer().getPluginManager().registerEvents(commands, this);
    for (String c : List.of("chat", "pay", "shop", "give", "study", "project", "startover", "goto", "role", "money", "eat")) {
      org.bukkit.command.PluginCommand pc = getCommand(c);
      if (pc != null) pc.setTabCompleter(commands);
    }
    getServer().getPluginManager().registerEvents(new org.bukkit.event.Listener() {
      /** A role's skin: its holder logs in under the UUID that draws the default skin the pack replaced. */
      @org.bukkit.event.EventHandler
      public void onLogin(org.bukkit.event.player.AsyncPlayerPreLoginEvent e) {
        java.util.UUID id = profiles.get(e.getName());
        if (id != null) e.setPlayerProfile(Bukkit.createProfile(id, e.getName()));
      }

      /** The allow-list checks that other UUID: its holder is let in when their own name is on it. */
      @org.bukkit.event.EventHandler
      public void onAllowList(org.bukkit.event.player.PlayerLoginEvent e) {
        if (e.getResult() != org.bukkit.event.player.PlayerLoginEvent.Result.KICK_WHITELIST) return;
        java.util.Set<java.util.UUID> allowed = new java.util.HashSet<>();
        for (org.bukkit.OfflinePlayer p : Bukkit.getWhitelistedPlayers()) allowed.add(p.getUniqueId());
        if (SkinLogin.admit(e.getPlayer().getName(), profiles, allowed)) e.allow();
      }
    }, this);
    grounds = new Grounds((p, c) -> chat.notice(p, c));
    getServer().getPluginManager().registerEvents(grounds, this);
    getServer().getPluginManager().registerEvents(exams, this);
    food = new Food(this);
    getServer().getPluginManager().registerEvents(food, this);
    getServer().getScheduler().runTaskTimer(this, food::tick, 1, 1);
    herds = new Herds(this);
    getServer().getScheduler().runTaskTimer(this, herds::tick, 100, 100);
    getServer().getScheduler().runTaskTimer(this, hud::tick, 20, 20);
    getServer().getScheduler().runTaskTimer(this, chat::tick, 20, 20);
    getServer().getScheduler().runTaskTimer(this, hud::drawTrails, 5, 5);
  }

  @Override
  public void onDisable() {
    exams.close();
    clear();
    if (pack != null) pack.stop();
  }

  boolean isPerson(Player p) { return people.contains(p.getName()); }

  World world() { return Bukkit.getWorlds().get(0); }

  /** A click, as the line the person could have typed. */
  void send(Player p, String line) { outbox.add(p.getName() + " " + line); }

  State state(String name) { return states.computeIfAbsent(name, n -> new State()); }

  /** A person's own command, /hud: hide or show the screen, or move the schedule (left) or the profile (right). */
  private boolean hudCommand(CommandSender sender, String[] args) {
    if (!(sender instanceof Player p) || !isPerson(p)) {
      sender.sendMessage("/hud is for the people in a run");
      return true;
    }
    if (args.length == 2 && (args[0].equals("left") || args[0].equals("right"))) {
      try { hud.move(p, args[0].equals("right"), Integer.parseInt(args[1])); } catch (NumberFormatException e) { return false; }
      return true;
    }
    if (args.length > 0) return false;
    hud.toggle(p);
    return true;
  }

  /** Talking to one's whole team (a team project): what the person types goes to each teammate as a whisper. */
  static final String TEAM = "@team";

  /** Who a person talks to, in words: a name, or "my team". */
  static String talkWords(String to) { return TEAM.equals(to) ? "my team" : to; }

  /** From now on what the person types goes to `to` only (a name, or TEAM: every teammate), as a whisper; the chat label says so. */
  void talk(Player p, String to) {
    talkingTo.put(p.getName(), to);
    chat.notice(p, net.kyori.adventure.text.Component.text("What you type goes to " + (TEAM.equals(to) ? "your team" : to) + " only; /chat all for everyone", ChatBar.colour(to)));
    hud.update(p);
  }

  /** Back to talking to everyone; why, on the action bar. */
  void endTalk(Player p, String why) {
    if (talkingTo.remove(p.getName()) == null) return;
    chat.notice(p, net.kyori.adventure.text.Component.text(why + ": you talk to everyone again", net.kyori.adventure.text.format.NamedTextColor.YELLOW));
    hud.update(p);
  }

  /** A talk ends when the other is gone or too far. */
  void checkTalk(Player p) {
    String to = talkingTo.get(p.getName());
    if (to == null) return;
    if (TEAM.equals(to)) { if (state(p.getName()).team == null) endTalk(p, "You are in no team"); return; }
    Player o = Bukkit.getPlayerExact(to);
    if (o == null) endTalk(p, to + " left");
    else if (o.getWorld() != p.getWorld() || o.getLocation().distance(p.getLocation()) > TALK_BLOCKS) endTalk(p, to + " is too far away");
  }

  /** Where the compass points for a person: the engine's target (a room they picked under "Where is…" among them). */
  Room target(String name) {
    String r = state(name).target;
    return r == null ? null : rooms.get(r);
  }

  @Override
  public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
    if (command.getName().equals("hud")) return hudCommand(sender, args);
    if (command.getName().equals("all")) {
      if (sender instanceof Player p && isPerson(p)) commands.chat(p, new String[] {"all"});
      return true;
    }
    if (command.getName().equals("chat")) {
      if (sender instanceof Player p && isPerson(p)) commands.chat(p, args);
      else sender.sendMessage("/chat is for the people in a run");
      return true;
    }
    if (!command.getName().equals("simkit")) {
      // A menu action's command: a person's goes to the engine before it gets here (Commands.onCommand).
      sender.sendMessage("/" + command.getName() + " is for the people in a run");
      return true;
    }
    // Only the engine, over RCON (or the server console): never a player, operator or not.
    if (!(sender instanceof ConsoleCommandSender || sender instanceof RemoteConsoleCommandSender)) {
      sender.sendMessage("simkit is the engine's: run it over RCON");
      return true;
    }
    if (args.length == 0) return false;
    String rest = String.join(" ", Arrays.copyOfRange(args, 1, args.length));
    try {
      switch (args[0]) {
        case "person" -> {
          people.add(args[1]);
          Player p = Bukkit.getPlayerExact(args[1]);
          if (p != null) { hud.join(p); p.updateCommands(); }
        }
        case "room" -> rooms.put(args[1], new Room(args[1], new Location(world(), d(args[2]) + 0.5, d(args[3]), d(args[4]) + 0.5), args[5]));
        case "board" -> hud.blackboard(args[1], new Location(world(), d(args[2]), d(args[3]), d(args[4])), String.join(" ", Arrays.copyOfRange(args, 5, args.length)).replace("|", "\n"));
        case "label" -> hud.label(new Location(world(), d(args[1]), d(args[2]), d(args[3])), String.join(" ", Arrays.copyOfRange(args, 4, args.length)));
        case "shop" -> shop.put(args[1], Integer.parseInt(args[2]));
        case "currency" -> currency = rest;
        case "radius" -> radius = d(args[1]);
        case "timetable" -> timetable.add(new Slot(args[1], Integer.parseInt(args[2]), args[3].equals("-") ? null : args[3]));
        case "period" -> {
          JsonObject j = JsonParser.parseString(rest).getAsJsonObject();
          period = new Period(j.get("name").getAsString(), j.get("seconds").getAsInt(), System.currentTimeMillis(),
            j.get("title").getAsString(), j.has("subtitle") ? j.get("subtitle").getAsString() : "", j.has("day") ? j.get("day").getAsInt() : null);
          bell = null;
          hud.periodStarts();
        }
        case "bell" -> {
          JsonObject j = JsonParser.parseString(rest).getAsJsonObject();
          bell = new Bell(j.get("next").getAsString(), j.get("seconds").getAsInt(), System.currentTimeMillis());
          hud.bell(j.get("title").getAsString(), j.get("subtitle").getAsString());
        }
        case "title" -> {
          JsonObject j = JsonParser.parseString(rest).getAsJsonObject();
          hud.title(j.get("title").getAsString(), j.get("subtitle").getAsString());
        }
        case "lead" -> {
          leadRole = args[1];
          leads.clear();
          leads.addAll(Arrays.asList(args).subList(2, args.length));
          hud.leadTags();
        }
        case "unpacked" -> {
          // A line for those who do not see the panels: every agent, and people whose client has no pack.
          net.kyori.adventure.text.Component line = net.kyori.adventure.text.serializer.gson.GsonComponentSerializer.gson().deserialize(rest.substring(rest.indexOf(' ') + 1));
          for (Player p : args[1].equals("*") ? List.copyOf(Bukkit.getOnlinePlayers()) : java.util.stream.Stream.ofNullable(Bukkit.getPlayerExact(args[1])).toList())
            hud.unpacked(p, line);
        }
        case "noskins" -> { profiles.clear(); pack.clearSkins(); }
        case "skin" -> {
          if (!args[3].matches("(slim|wide)/[a-z]+") || !args[4].matches("[A-Za-z0-9._-]+\\.png")) throw new IllegalArgumentException("skin <name> <uuid> <slim|wide/default> <file.png>");
          pack.skin(args[3], java.nio.file.Files.readAllBytes(SKINS.resolve(args[4])));
          profiles.put(args[1], java.util.UUID.fromString(args[2]));
        }
        case "tour" -> { tour.clear(); tour.addAll(Arrays.asList(args).subList(1, args.length)); }
        case "travel" -> teleport = args[1].equals("teleport");
        case "sign" -> hud.sign(new Location(world(), d(args[1]), d(args[2]), d(args[3])), (float) d(args[4]),
          String.join(" ", Arrays.copyOfRange(args, 5, args.length)).replace("|", "\n"));
        case "trail" -> {
          List<int[]> cells = new ArrayList<>();
          for (int i = 2; i < args.length; i++) cells.add(Arrays.stream(args[i].split(",")).mapToInt(Integer::parseInt).toArray());
          trails.put(args[1], cells);
        }
        case "grounds" -> {
          sender.sendMessage(grounds.command(Arrays.copyOfRange(args, 1, args.length)));
          return true;
        }
        case "food" -> {
          sender.sendMessage(food.command(args[1], Arrays.copyOfRange(args, 2, args.length)));
          return true;
        }
        case "starving" -> {
          food.starving(args[1].equals("-") ? 0 : Integer.parseInt(args[1]));
        }
        case "mending" -> {
          food.mending(args[1].equals("-") ? 0 : Integer.parseInt(args[1]));
        }
        case "herds" -> {
          herds.every(args[1].equals("-") ? 0 : Long.parseLong(args[1]));
        }
        case "holding" -> {
          sender.sendMessage("holding=" + String.join(",", hud.holding()));
          return true;
        }
        case "state" -> {
          JsonObject j = JsonParser.parseString(String.join(" ", Arrays.copyOfRange(args, 2, args.length))).getAsJsonObject();
          State s = state(args[1]);
          if (j.has("coins")) s.coins = j.get("coins").getAsString();
          if (j.has("role")) s.role = j.get("role").getAsString();
          if (j.has("period")) s.period = j.get("period").getAsString();
          if (j.has("room")) s.room = j.get("room").getAsString();
          if (j.has("say")) s.say = j.get("say").getAsBoolean();
          s.target = j.has("target") && !j.get("target").isJsonNull() ? j.get("target").getAsString() : null;
          s.team = j.has("team") ? j.get("team").getAsString() : null;
          s.teamRoom = j.has("teamRoom") ? j.get("teamRoom").getAsString() : null;
          s.quest = j.has("quest") ? j.get("quest").getAsString() : null;
          s.project = j.has("project") ? strings(j.getAsJsonArray("project")) : List.of();
          s.mates = j.has("mates") ? strings(j.getAsJsonArray("mates")) : List.of();
          s.meal = j.has("meal") && j.get("meal").getAsBoolean();
          Player p = Bukkit.getPlayerExact(args[1]);
          if (p != null && isPerson(p)) hud.update(p);
        }
        case "poll" -> {
          StringBuilder out = new StringBuilder();
          for (String line; (line = outbox.poll()) != null; ) out.append(line).append('\n');
          sender.sendMessage(out.toString());
          return true;
        }
        case "exam" -> {
          sender.sendMessage(exams.command(Arrays.copyOfRange(args, 1, args.length)));
          return true;
        }
        case "clear" -> clear();
        case "status" -> {
          sender.sendMessage("people=" + String.join(",", people) + " rooms=" + rooms.size() + " labels=" + hud.labels() + " shop=" + shop.size()
            + " timetable=" + timetable.size() + " period=" + (period == null ? "-" : period.name()));
          return true;
        }
        default -> { return false; }
      }
    } catch (RuntimeException | java.io.IOException e) {
      sender.sendMessage("simkit " + args[0] + ": " + e);
      return true;
    }
    sender.sendMessage("ok");
    return true;
  }

  private static double d(String s) { return Double.parseDouble(s); }

  private static List<String> strings(com.google.gson.JsonArray a) {
    List<String> out = new ArrayList<>();
    a.forEach(e -> out.add(e.getAsString()));
    return out;
  }

  /** The run is over: every kit, label, sidebar and bar taken away, and the people forgotten. */
  void clear() {
    if (exams != null) exams.over();
    List<Player> were = hud == null ? List.of() : hud.people();
    if (hud != null) hud.clear();
    if (food != null) food.clear();
    people.clear();
    rooms.clear();
    shop.clear();
    timetable.clear();
    states.clear();
    outbox.clear();
    tour.clear();
    trails.clear();
    currency = "coins";
    radius = 6;
    teleport = false;
    talkingTo.clear();
    leads.clear();
    leadRole = "teacher";
    period = null;
    bell = null;
    for (Player p : were) p.updateCommands(); // every command again, now they are in no run
  }
}
