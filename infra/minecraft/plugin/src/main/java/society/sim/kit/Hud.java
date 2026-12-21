package society.sim.kit;

import io.papermc.paper.scoreboard.numbers.NumberFormat;
import java.net.URI;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import net.kyori.adventure.bossbar.BossBar;
import net.kyori.adventure.resource.ResourcePackInfo;
import net.kyori.adventure.resource.ResourcePackRequest;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.format.TextDecoration;
import net.kyori.adventure.title.Title;
import org.bukkit.Bukkit;
import org.bukkit.Color;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.NamespacedKey;
import org.bukkit.Particle;
import org.bukkit.Sound;
import org.bukkit.entity.Display;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Player;
import org.bukkit.entity.TextDisplay;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.event.player.PlayerQuitEvent;
import org.bukkit.event.player.PlayerResourcePackStatusEvent;
import org.bukkit.event.world.EntitiesLoadEvent;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;
import org.bukkit.persistence.PersistentDataType;
import org.bukkit.scoreboard.Criteria;
import org.bukkit.scoreboard.DisplaySlot;
import org.bukkit.scoreboard.Objective;
import org.bukkit.scoreboard.Scoreboard;
import org.bukkit.util.Transformation;
import org.joml.AxisAngle4f;
import org.joml.Vector3f;

/**
 * What a person sees: the kit in the hotbar; in the top-right corner their profile (coins, role, team, where they
 * are, where the compass points); in the top-left corner the schedule, the day's periods with the one now marked and
 * the time to the next (both drawn by Panel with the pack; without it the profile and the period are the sidebar);
 * the period's boss bar and title; the passing bell; the compass and its trail on the floor; the labels over the
 * rooms' doors and the signs on the way. /hud hides or shows the panels (or the sidebar), and moves them.
 */
final class Hud implements Listener {
  /** Every label and sign carries this tag, so one left behind by a server stopped mid-run is removed when its chunk loads. */
  static final String LABEL_TAG = "simkit_label";
  private static final String[] LINES = {"coins", "role", "team", "quest", "room", "period"};
  /** The pack's id, so a person's client keeps one copy of it. */
  private static final UUID PACK_ID = UUID.nameUUIDFromBytes("sim-society kit pack".getBytes());

  private final SimKit kit;
  final NamespacedKey kitKey;
  private final List<UUID> labels = new ArrayList<>();
  private final Map<String, Scoreboard> boards = new HashMap<>();
  private final BossBar bar = BossBar.bossBar(Component.empty(), 1f, BossBar.Color.YELLOW, BossBar.Overlay.PROGRESS);
  /** Each person's panels: a white bar, see-through with the pack, whose title is the schedule and the profile. */
  private final Map<String, BossBar> panels = new HashMap<>();
  /** People whose client took the pack: they get the panels instead of the sidebar. */
  private final Set<String> packed = new HashSet<>();
  /** Lines for those without the panels (SimKit "unpacked"), held for a person whose client has not answered the pack yet. */
  private final Map<String, List<Component>> waiting = new HashMap<>();
  /** How long a client may take to answer the pack before its held lines are sent anyway. */
  private static final long PACK_WAIT_TICKS = 20 * 30;
  /** People who hid their screen with /hud. */
  private final Set<String> hidden = new HashSet<>();
  /** Where each person put their panels, saved across runs. */
  private final Offsets offsets;
  /** The same, as read when each person joined. */
  private final Map<String, Offsets.Of> placed = new HashMap<>();

  Hud(SimKit kit) {
    this.kit = kit;
    kitKey = new NamespacedKey(kit, "kit");
    offsets = new Offsets(kit.getDataFolder().toPath().resolve("hud.json"));
  }

  int labels() { return labels.size(); }

  // --- the kit in the hotbar

  ItemStack book() {
    return item(Material.BOOK, "book", Component.text("Student book", NamedTextColor.GOLD),
      List.of(Component.text("Right-click: talk to one person, pay, shop,", NamedTextColor.GRAY), Component.text("help, hide or show the screen.", NamedTextColor.GRAY)));
  }

  ItemStack compass() {
    return item(Material.COMPASS, "compass", Component.text("Campus compass", NamedTextColor.AQUA),
      List.of(Component.text("Points to where your period is, or your dorm", NamedTextColor.GRAY), Component.text("at night. Hold it: a trail on the floor shows the way.", NamedTextColor.GRAY),
        Component.text("Right-click: point it to any room.", NamedTextColor.GRAY)));
  }

  private ItemStack item(Material m, String kind, Component name, List<Component> lore) {
    ItemStack it = new ItemStack(m);
    ItemMeta meta = it.getItemMeta();
    meta.displayName(name.decoration(TextDecoration.ITALIC, false));
    meta.lore(lore.stream().map(c -> c.decoration(TextDecoration.ITALIC, false)).toList());
    meta.getPersistentDataContainer().set(kitKey, PersistentDataType.STRING, kind);
    meta.setMaxStackSize(1);
    it.setItemMeta(meta);
    return it;
  }

  /** "book", "compass", or null for anything else. */
  String kindOf(ItemStack it) {
    if (it == null || !it.hasItemMeta()) return null;
    return it.getItemMeta().getPersistentDataContainer().get(kitKey, PersistentDataType.STRING);
  }

  /**
   * The book in the first hotbar slot and the compass in the second, and never more than one of each: a kit item on the
   * cursor or in the 2x2 crafting grid counts as held, and any extra copy in the inventory is taken away.
   */
  private void handOut(Player p) {
    ItemStack[] contents = p.getInventory().getContents();
    List<String> kinds = new ArrayList<>();
    for (ItemStack it : contents) kinds.add(kindOf(it));
    List<String> elsewhere = new ArrayList<>();
    elsewhere.add(kindOf(p.getItemOnCursor()));
    if (p.getOpenInventory().getTopInventory().getType() == org.bukkit.event.inventory.InventoryType.CRAFTING)
      for (ItemStack it : p.getOpenInventory().getTopInventory().getContents()) elsewhere.add(kindOf(it));
    for (int i : extras(kinds, elsewhere)) p.getInventory().setItem(i, null);
    if (!kinds.contains("book") && !elsewhere.contains("book")) give(p, 0, book());
    if (!kinds.contains("compass") && !elsewhere.contains("compass")) give(p, 1, compass());
  }

  /** Inventory slots holding a kit item already held once (earlier in the inventory, or on the cursor or crafting grid). */
  static List<Integer> extras(List<String> inventory, List<String> elsewhere) {
    Set<String> seen = new HashSet<>();
    for (String k : elsewhere) if (k != null) seen.add(k);
    List<Integer> out = new ArrayList<>();
    for (int i = 0; i < inventory.size(); i++) {
      String k = inventory.get(i);
      if (k != null && !seen.add(k)) out.add(i);
    }
    return out;
  }

  /** Puts a kit item in its hotbar slot; whatever the person held there (seeds picked up on the way) moves aside, or drops at their feet. */
  private void give(Player p, int slot, ItemStack it) {
    ItemStack there = p.getInventory().getItem(slot);
    p.getInventory().setItem(slot, it);
    if (there == null || there.getType().isAir()) return;
    for (ItemStack left : p.getInventory().addItem(there).values()) p.getWorld().dropItem(p.getLocation(), left);
  }

  /** A person is in the run (or came back): the kit, the sidebar, the labels, the bar. */
  void join(Player p) {
    handOut(p);
    Scoreboard sb = Bukkit.getScoreboardManager().getNewScoreboard();
    Objective o = sb.registerNewObjective("simkit", Criteria.DUMMY, Component.text(p.getName(), NamedTextColor.GOLD, TextDecoration.BOLD));
    o.numberFormat(NumberFormat.blank());
    for (int i = 0; i < LINES.length; i++) o.getScore(LINES[i]).setScore(LINES.length - i);
    boards.put(p.getName(), sb);
    leadTag(sb);
    for (UUID id : labels) {
      Entity e = Bukkit.getEntity(id);
      if (e != null) p.showEntity(kit, e);
    }
    placed.put(p.getName(), offsets.get(p.getName()));
    // The panels' bar first, so it sits at the very top and the period's bar below it.
    p.hideBossBar(bar);
    BossBar panel = panels.computeIfAbsent(p.getName(), n -> BossBar.bossBar(Component.empty(), 0f, BossBar.Color.WHITE, BossBar.Overlay.PROGRESS));
    show(p);
    if (kit.packServed && !packed.contains(p.getName())) {
      waiting.putIfAbsent(p.getName(), new ArrayList<>());
      Bukkit.getScheduler().runTaskLater(kit, () -> flush(p.getName()), PACK_WAIT_TICKS);
    }
    if (kit.packServed && !packed.contains(p.getName()))
      p.sendResourcePacks(ResourcePackRequest.resourcePackRequest()
        .packs(ResourcePackInfo.resourcePackInfo(PACK_ID, URI.create(Pack.URL), kit.pack.sha1))
        .prompt(Component.text("The student kit draws your day's schedule and your profile in the top corners with this pack.", NamedTextColor.YELLOW))
        .required(false).build());
    update(p);
    p.sendMessage(kit.commands.switchLine(p));
  }

  boolean packed(Player p) { return packed.contains(p.getName()); }

  boolean hidden(Player p) { return hidden.contains(p.getName()); }

  /** How far left of the centre the person put the schedule's left edge (/hud left): the chat label starts there too. */
  int left(Player p) { return placed.getOrDefault(p.getName(), new Offsets.Of(Panel.LEFT, Panel.RIGHT)).left(); }

  /** A line for those who do not see the panels: sent, held until the person's client answers the pack, or dropped. */
  void unpacked(Player p, Component line) {
    if (!kit.isPerson(p)) { p.sendMessage(line); return; }
    List<Component> held = waiting.get(p.getName());
    if (held != null) held.add(line);
    else if (!packed.contains(p.getName())) p.sendMessage(line);
  }

  /** The lines held for a person, sent: their client declined the pack, failed, or never answered. */
  private void flush(String name) {
    List<Component> held = waiting.remove(name);
    Player p = Bukkit.getPlayerExact(name);
    if (held != null && p != null) held.forEach(p::sendMessage);
  }

  /** On each person's own scoreboard, so agents' clients never see it: the lead's name tag, "Prof. Tomas" in gold. */
  private void leadTag(Scoreboard sb) {
    org.bukkit.scoreboard.Team t = sb.getTeam("simkit_lead");
    if (t == null) t = sb.registerNewTeam("simkit_lead");
    for (String e : Set.copyOf(t.getEntries())) t.removeEntry(e);
    t.prefix(Component.text(Chat.nameTag(kit.leadRole) + " ", NamedTextColor.GOLD));
    t.color(NamedTextColor.GOLD);
    for (String n : kit.leads) t.addEntry(n);
  }

  void leadTags() { for (Scoreboard sb : boards.values()) leadTag(sb); }

  /** The panels (or, without the pack, the sidebar) and the period's bar as the person wants them: shown, or hidden with /hud. */
  private void show(Player p) {
    BossBar panel = panels.get(p.getName());
    boolean on = !hidden.contains(p.getName()), pack = packed.contains(p.getName());
    Scoreboard sb = boards.get(p.getName());
    if (sb != null) {
      sb.getObjective("simkit").setDisplaySlot(on && !pack ? DisplaySlot.SIDEBAR : null);
      p.setScoreboard(sb);
    }
    if (panel != null) { if (on && pack) p.showBossBar(panel); else p.hideBossBar(panel); }
    if (kit.period != null) p.showBossBar(bar);
  }

  /** /hud: the screen hidden, or shown again. */
  void toggle(Player p) {
    if (!hidden.remove(p.getName())) hidden.add(p.getName());
    show(p);
    kit.chat.notice(p, Component.text(hidden.contains(p.getName()) ? "Screen hidden: /hud shows it again" : "Screen shown: /hud hides it", NamedTextColor.YELLOW));
  }

  /** /hud left|right <pixels>: the schedule's left edge, or the profile's right edge, that far from the screen's centre; saved. */
  void move(Player p, boolean right, int px) {
    Offsets.Of was = placed.getOrDefault(p.getName(), offsets.get(p.getName()));
    Offsets.Of now = right ? new Offsets.Of(was.left(), Offsets.clamp(px)) : new Offsets.Of(Offsets.clamp(px), was.right());
    placed.put(p.getName(), now);
    panel(p);
    String saved;
    try { offsets.put(p.getName(), now); saved = "saved for next time"; } catch (java.io.IOException e) { saved = "not saved: " + e.getMessage(); }
    kit.chat.notice(p, Component.text((right ? "Profile's right edge " + now.right() + " px right" : "Schedule's left edge " + now.left() + " px left")
      + " of the centre (" + (right ? Panel.RIGHT : Panel.LEFT) + " at first), " + saved, NamedTextColor.YELLOW));
  }

  @EventHandler
  public void onPack(PlayerResourcePackStatusEvent e) {
    Player p = e.getPlayer();
    if (!kit.isPerson(p)) return;
    if (e.getStatus() == PlayerResourcePackStatusEvent.Status.SUCCESSFULLY_LOADED) {
      packed.add(p.getName());
      waiting.remove(p.getName());
      p.hideBossBar(bar); // the panel goes back on top
      show(p);
      update(p);
    } else if (e.getStatus() == PlayerResourcePackStatusEvent.Status.DECLINED || e.getStatus() == PlayerResourcePackStatusEvent.Status.FAILED_DOWNLOAD
      || e.getStatus() == PlayerResourcePackStatusEvent.Status.INVALID_URL || e.getStatus() == PlayerResourcePackStatusEvent.Status.FAILED_RELOAD
      || e.getStatus() == PlayerResourcePackStatusEvent.Status.DISCARDED) {
      packed.remove(p.getName());
      flush(p.getName());
      show(p);
      p.sendMessage(Component.text("[Kit] ", NamedTextColor.GOLD).append(Component.text("Without the pack your profile and the period now are on the sidebar, and the day's schedule is in the book's Help.")));
    }
  }

  @EventHandler
  public void onJoin(PlayerJoinEvent e) { if (kit.isPerson(e.getPlayer())) join(e.getPlayer()); }

  @EventHandler
  public void onQuit(PlayerQuitEvent e) {
    String n = e.getPlayer().getName();
    boards.remove(n);
    packed.remove(n);
    waiting.remove(n);
    kit.talkingTo.remove(n);
    kit.chat.forget(n);
  }

  // --- what the engine pushes

  /** The sidebar and the compass, from the engine's last state for this person. */
  void update(Player p) {
    handOut(p);
    SimKit.State s = kit.state(p.getName());
    Scoreboard sb = boards.get(p.getName());
    SimKit.Room to = kit.target(p.getName());
    if (sb != null) {
      Objective o = sb.getObjective("simkit");
      line(o, "coins", "Coins: ", s.coins.equals("-") ? "-" : s.coins + " " + kit.currency, NamedTextColor.GOLD);
      line(o, "role", "Role: ", s.role, NamedTextColor.LIGHT_PURPLE);
      if (s.team == null) sb.resetScores("team");
      else { o.getScore("team").setScore(score("team")); line(o, "team", "Team: ", s.team, NamedTextColor.GREEN); }
      if (s.quest == null) sb.resetScores("quest");
      else { o.getScore("quest").setScore(score("quest")); line(o, "quest", "", s.quest, NamedTextColor.GREEN); }
      line(o, "room", "You are in: ", s.room, NamedTextColor.WHITE);
      // The sidebar stands in for the panels without the pack, the period with it.
      if (packed.contains(p.getName())) sb.resetScores("period");
      else { o.getScore("period").setScore(score("period")); line(o, "period", "Now: ", s.period, NamedTextColor.YELLOW); }
    }
    if (to != null) p.setCompassTarget(to.entry());
    panel(p);
  }

  /** A sidebar line's place, top first. */
  private static int score(String entry) { return LINES.length - java.util.Arrays.asList(LINES).indexOf(entry); }

  private static void line(Objective o, String entry, String head, String value, NamedTextColor colour) {
    o.getScore(entry).customName(Component.text(head, NamedTextColor.GRAY).append(Component.text(value, colour)));
  }

  /** A period begins: its title on every person's screen, its bar from full. */
  void periodStarts() {
    SimKit.Period pd = kit.period;
    Title t = Title.title(Component.text(pd.title(), NamedTextColor.GOLD), Component.text(pd.subtitle(), NamedTextColor.YELLOW),
      Title.Times.times(Duration.ofMillis(300), Duration.ofMillis(3500), Duration.ofMillis(700)));
    for (Player p : people()) {
      p.showTitle(t);
      p.showBossBar(bar);
      update(p);
    }
    tick();
  }

  /** The passing bell: a ring, and the next period's title. */
  void bell(String title, String subtitle) {
    Title t = Title.title(Component.text(title, NamedTextColor.AQUA), Component.text(subtitle, NamedTextColor.YELLOW),
      Title.Times.times(Duration.ofMillis(200), Duration.ofMillis(2500), Duration.ofMillis(500)));
    for (Player p : people()) {
      p.playSound(p.getLocation(), Sound.BLOCK_BELL_USE, 1f, 1f);
      p.showTitle(t);
      update(p);
    }
  }

  /** A title on every person's screen (a tour stop's room). */
  void title(String title, String subtitle) {
    Title t = Title.title(Component.text(title, NamedTextColor.GOLD), Component.text(subtitle, NamedTextColor.YELLOW),
      Title.Times.times(Duration.ofMillis(300), Duration.ofMillis(4000), Duration.ofMillis(700)));
    for (Player p : people()) p.showTitle(t);
  }

  /** Seconds left in the period now, or -1 when it has no end (the night). */
  private long secondsLeft() {
    SimKit.Period pd = kit.period;
    if (pd == null || pd.seconds() <= 0) return -1;
    return Math.max(0, pd.seconds() - (System.currentTimeMillis() - pd.startMillis()) / 1000);
  }

  private static String clock(long s) { return s / 60 + ":" + String.format("%02d", s % 60); }

  /** The schedule panel's lines: the day, its periods (or the tour's stops) with the one now marked, and what is next. */
  List<List<Panel.Seg>> schedule(Player p) {
    String teamRoom = kit.state(p.getName()).teamRoom;
    List<List<Panel.Seg>> out = new ArrayList<>();
    SimKit.Period pd = kit.period;
    boolean touring = pd != null && pd.name().startsWith("tour-");
    String day = pd == null ? "Your day" : touring ? "Presentation day" : pd.name().equals("night") ? "Night"
      : pd.day() == null ? "Today" : "Day " + pd.day();
    out.add(Panel.line(new Panel.Seg(0, day, NamedTextColor.GOLD)));
    int now = -1;
    List<String[]> rows = new ArrayList<>();
    if (touring) for (String r : kit.tour) { if (pd.name().equals("tour-" + r)) now = rows.size(); rows.add(new String[] {Menus.words(r), ""}); }
    else for (SimKit.Slot s : kit.timetable) {
      if (pd != null && s.name().equals(pd.name())) now = rows.size();
      rows.add(new String[] {Menus.words(s.name()), roomWords(s.room(), teamRoom)});
    }
    int col = roomColumn(rows);
    for (int i = 0; i < rows.size() && out.size() < Panel.LINES - 2; i++) {
      boolean cur = i == now, past = now >= 0 && i < now;
      NamedTextColor c = cur ? NamedTextColor.YELLOW : past ? NamedTextColor.DARK_GRAY : NamedTextColor.WHITE;
      out.add(Panel.line(new Panel.Seg(0, cur ? ">" : "", NamedTextColor.YELLOW), new Panel.Seg(8, rows.get(i)[0], c),
        new Panel.Seg(col, rows.get(i)[1], cur ? NamedTextColor.AQUA : past ? NamedTextColor.DARK_GRAY : NamedTextColor.GRAY)));
    }
    long left = secondsLeft();
    String next;
    NamedTextColor colour = NamedTextColor.AQUA;
    if (kit.bell != null) {
      long in = Math.max(0, kit.bell.seconds() - (System.currentTimeMillis() - kit.bell.startMillis()) / 1000);
      SimKit.Slot to = kit.timetable.stream().filter(s -> s.name().equals(kit.bell.next())).findFirst().orElse(null);
      next = "Bell: " + Menus.words(kit.bell.next()) + (to != null && to.room() != null ? " in " + roomWords(to.room(), teamRoom) : "") + ", " + clock(in);
      colour = NamedTextColor.RED;
    } else if (pd == null) next = "";
    else if (pd.name().equals("night")) next = "Sleep: the day starts soon";
    else if (touring) next = "Follow the tour, " + clock(Math.max(0, left));
    else if (now >= 0 && now + 1 < rows.size()) next = "Next: " + rows.get(now + 1)[0] + " in " + clock(Math.max(0, left));
    else next = "Night in " + clock(Math.max(0, left));
    out.add(Panel.line());
    out.add(Panel.line(new Panel.Seg(0, next, colour)));
    return out;
  }

  /** Where the room column starts: past the longest period name, so "Free afternoon" never runs into its room. */
  static int roomColumn(List<String[]> rows) {
    int w = 0;
    for (String[] r : rows) w = Math.max(w, Panel.width(r[0]));
    return Math.max(62, 8 + w + 6);
  }

  /** Where a period is held, in the panel's words, or nothing when it has no one room; "@team" is the team room. */
  static String roomWords(String room, String teamRoom) {
    if (room == null) return "";
    if (room.equals("@team")) return teamRoom == null ? "your team's room" : Menus.words(teamRoom);
    return Menus.words(room);
  }

  /** The profile panel's lines, right-aligned in the top-right corner: what the sidebar shows without the pack. */
  List<List<Panel.Seg>> profile(Player p) {
    SimKit.State s = kit.state(p.getName());
    List<List<Panel.Seg>> out = new ArrayList<>();
    out.add(Panel.line(new Panel.Seg(0, p.getName(), NamedTextColor.GOLD)));
    out.add(pair("Coins: ", s.coins.equals("-") ? "-" : s.coins + " " + kit.currency, NamedTextColor.GOLD));
    out.add(pair("Role: ", s.role, NamedTextColor.LIGHT_PURPLE));
    if (s.team != null) out.add(pair("Team: ", s.team, NamedTextColor.GREEN));
    if (s.quest != null) out.add(pair("", s.quest, NamedTextColor.GREEN));
    out.add(pair("You are in: ", s.room, NamedTextColor.WHITE));
    return out;
  }

  private static List<Panel.Seg> pair(String head, String value, NamedTextColor colour) {
    return Panel.line(new Panel.Seg(0, head, NamedTextColor.GRAY), new Panel.Seg(Panel.width(Panel.ascii(head)), value, colour));
  }

  /** A person's panels, drawn again. */
  private void panel(Player p) {
    BossBar b = panels.get(p.getName());
    if (b == null || !packed.contains(p.getName())) return;
    Offsets.Of of = placed.getOrDefault(p.getName(), new Offsets.Of(Panel.LEFT, Panel.RIGHT));
    b.name(Panel.render(new Panel.Block(schedule(p), -of.left(), false), new Panel.Block(profile(p), of.right(), true)));
  }

  /** Every second: the bar counts the period down, and each panel with it. */
  void tick() {
    for (Player p : people()) { kit.checkTalk(p); panel(p); }
    SimKit.Period pd = kit.period;
    if (pd == null) return;
    long left = pd.seconds() <= 0 ? 0 : Math.max(0, pd.seconds() - (System.currentTimeMillis() - pd.startMillis()) / 1000);
    bar.progress(pd.seconds() <= 0 ? 1f : (float) left / pd.seconds());
    bar.name(Component.text(pd.title() + (pd.seconds() > 0 ? "  ·  " + left / 60 + ":" + String.format("%02d", left % 60) + " left" : "")));
    bar.color(pd.seconds() > 0 && left <= 10 ? BossBar.Color.RED : BossBar.Color.YELLOW);
  }

  // --- the trail under a held compass

  boolean holdsCompass(Player p) { return "compass".equals(kindOf(p.getInventory().getItemInMainHand())); }

  /** People holding the compass now: the engine finds their way (src/sim/people.ts). */
  List<String> holding() {
    List<String> out = new ArrayList<>();
    for (Player p : people()) if (holdsCompass(p)) out.add(p.getName());
    return out;
  }

  private static final Particle.DustOptions TRAIL = new Particle.DustOptions(Color.fromRGB(80, 220, 255), 0.9f);

  /** Four times a second: the next stretch of each held compass's way, as dust on the floor, seen by that person only. */
  void drawTrails() {
    for (Player p : people()) {
      List<int[]> cells = kit.trails.get(p.getName());
      if (cells == null || cells.isEmpty() || !holdsCompass(p)) continue;
      Location at = p.getLocation();
      int from = 0;
      double best = Double.MAX_VALUE;
      for (int i = 0; i < cells.size(); i++) {
        int[] c = cells.get(i);
        double d = Math.pow(c[0] + 0.5 - at.getX(), 2) + Math.pow(c[1] - at.getY(), 2) * 4 + Math.pow(c[2] + 0.5 - at.getZ(), 2);
        if (d < best) { best = d; from = i; }
      }
      for (int i = from; i < Math.min(cells.size(), from + 24); i++) {
        int[] c = cells.get(i);
        p.spawnParticle(Particle.DUST, c[0] + 0.5, c[1] + 0.15, c[2] + 0.5, 1, 0, 0, 0, 0, TRAIL);
        if (i + 1 < cells.size()) {
          int[] n = cells.get(i + 1);
          p.spawnParticle(Particle.DUST, (c[0] + n[0]) / 2.0 + 0.5, (c[1] + n[1]) / 2.0 + 0.15, (c[2] + n[2]) / 2.0 + 0.5, 1, 0, 0, 0, 0, TRAIL);
        }
      }
    }
  }

  // --- labels over the rooms' doors, and signs on the way

  /** A room label's size: one line of text is about 0.4 blocks high, readable across a corridor. */
  static final float LABEL_SCALE = 1.6f;
  /** A sign's size: smaller than a room's label, as it may hold a line for each room the way leads to. */
  static final float SIGN_SCALE = 1.3f;

  /**
   * A floating label, shown to people only: agents' clients never receive it. Large, bold, white on a nearly opaque
   * black panel, lit at full brightness whatever the light where it floats (a dark corridor drew it dim, 2026-12-20),
   * and turned to face whoever looks at it, upright (a label tilting with the viewer's pitch was harder to read).
   */
  void label(Location at, String text) {
    display(at, Component.text(text, NamedTextColor.WHITE, TextDecoration.BOLD), Display.Billboard.VERTICAL, LABEL_SCALE, 210);
  }

  /** A sign at a turn of the way: fixed, facing whoever walks there (yaw), shown to people only, lit as a label is. */
  void sign(Location at, float yaw, String text) {
    at.setYaw(yaw);
    at.setPitch(0);
    display(at, Component.text(text, NamedTextColor.AQUA), Display.Billboard.FIXED, SIGN_SCALE, 200);
  }

  /** A blackboard's size: several lines over a crafting table, read from across a team room. */
  static final float BOARD_SCALE = 0.55f;
  /** Each team room's blackboard, by room. */
  private final Map<String, UUID> blackboards = new HashMap<>();

  /**
   * A team room's blackboard (src/sim/project.ts, board): its quest, next step and that step's crafting grid in words,
   * over the crafting table, shown to people only, dark green, left-aligned; written over when the engine sends it again.
   */
  void blackboard(String room, Location at, String text) {
    Component c = Component.text(text, NamedTextColor.WHITE);
    UUID id = blackboards.get(room);
    if (id != null && Bukkit.getEntity(id) instanceof TextDisplay d) { d.text(c); return; }
    TextDisplay d = display(at, c, Display.Billboard.VERTICAL, BOARD_SCALE, 220);
    d.setBackgroundColor(Color.fromARGB(225, 24, 52, 36));
    d.setAlignment(TextDisplay.TextAlignment.LEFT);
    d.setLineWidth(320);
    blackboards.put(room, d.getUniqueId());
  }

  private TextDisplay display(Location at, Component text, Display.Billboard billboard, float scale, int backgroundAlpha) {
    TextDisplay d = at.getWorld().spawn(at, TextDisplay.class, t -> {
      t.text(text);
      t.setBillboard(billboard);
      t.setBackgroundColor(Color.fromARGB(backgroundAlpha, 0, 0, 0));
      t.setShadowed(true);
      t.setSeeThrough(false);
      t.setBrightness(new Display.Brightness(15, 15));
      t.setTransformation(new Transformation(new Vector3f(), new AxisAngle4f(), new Vector3f(scale, scale, scale), new AxisAngle4f()));
      t.setVisibleByDefault(false);
      t.addScoreboardTag(LABEL_TAG);
    });
    labels.add(d.getUniqueId());
    for (Player p : people()) p.showEntity(kit, d);
    return d;
  }

  /** A label left over from a run the server never saw end. */
  @EventHandler
  public void onEntitiesLoad(EntitiesLoadEvent e) {
    for (Entity en : e.getEntities())
      if (en.getScoreboardTags().contains(LABEL_TAG) && !labels.contains(en.getUniqueId())) en.remove();
  }

  List<Player> people() {
    List<Player> out = new ArrayList<>();
    for (String n : kit.people) {
      Player p = Bukkit.getPlayerExact(n);
      if (p != null) out.add(p);
    }
    return out;
  }

  /** The kit taken back, the sidebar and bar hidden, the labels removed. */
  void clear() {
    for (Player p : people()) {
      for (ItemStack it : p.getInventory().getContents()) if (kindOf(it) != null) p.getInventory().remove(it);
      p.setScoreboard(Bukkit.getScoreboardManager().getMainScoreboard());
      p.hideBossBar(bar);
      BossBar panel = panels.get(p.getName());
      if (panel != null) p.hideBossBar(panel);
      p.setCompassTarget(p.getWorld().getSpawnLocation());
      p.closeInventory();
    }
    boards.clear();
    panels.clear();
    placed.clear();
    waiting.clear();
    hidden.clear();
    for (UUID id : labels) {
      Entity e = Bukkit.getEntity(id);
      if (e != null) e.remove();
    }
    labels.clear();
    blackboards.clear();
  }
}
