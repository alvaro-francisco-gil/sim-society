package society.sim.kit;

import io.papermc.paper.scoreboard.numbers.NumberFormat;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import net.kyori.adventure.bossbar.BossBar;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.format.TextDecoration;
import net.kyori.adventure.title.Title;
import org.bukkit.Bukkit;
import org.bukkit.Color;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.NamespacedKey;
import org.bukkit.entity.Display;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Player;
import org.bukkit.entity.TextDisplay;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.event.player.PlayerQuitEvent;
import org.bukkit.event.world.EntitiesLoadEvent;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;
import org.bukkit.persistence.PersistentDataType;
import org.bukkit.scoreboard.Criteria;
import org.bukkit.scoreboard.DisplaySlot;
import org.bukkit.scoreboard.Objective;
import org.bukkit.scoreboard.Scoreboard;

/** What a person sees: the kit in the hotbar, the sidebar, the period's boss bar and title, the compass, the room labels. */
final class Hud implements Listener {
  /** Every label carries this tag, so one left behind by a server stopped mid-run is removed when its chunk loads. */
  static final String LABEL_TAG = "simkit_label";
  private static final String[] LINES = {"coins", "period", "room", "goto", "role"};

  private final SimKit kit;
  final NamespacedKey kitKey;
  private final List<UUID> labels = new ArrayList<>();
  private final Map<String, Scoreboard> boards = new HashMap<>();
  private final BossBar bar = BossBar.bossBar(Component.empty(), 1f, BossBar.Color.YELLOW, BossBar.Overlay.PROGRESS);

  Hud(SimKit kit) {
    this.kit = kit;
    kitKey = new NamespacedKey(kit, "kit");
  }

  int labels() { return labels.size(); }

  // --- the kit in the hotbar

  ItemStack book() {
    return item(Material.BOOK, "book", Component.text("Student book", NamedTextColor.GOLD),
      List.of(Component.text("Right-click: pay, shop, your role,", NamedTextColor.GRAY), Component.text("the timetable, where each room is.", NamedTextColor.GRAY)));
  }

  ItemStack compass() {
    return item(Material.COMPASS, "compass", Component.text("Campus compass", NamedTextColor.AQUA),
      List.of(Component.text("Points to where your period is,", NamedTextColor.GRAY), Component.text("or your dorm at night. Right-click: where to.", NamedTextColor.GRAY)));
  }

  private ItemStack item(Material m, String kind, Component name, List<Component> lore) {
    ItemStack it = new ItemStack(m);
    ItemMeta meta = it.getItemMeta();
    meta.displayName(name.decoration(TextDecoration.ITALIC, false));
    meta.lore(lore.stream().map(c -> c.decoration(TextDecoration.ITALIC, false)).toList());
    meta.getPersistentDataContainer().set(kitKey, PersistentDataType.STRING, kind);
    it.setItemMeta(meta);
    return it;
  }

  /** "book", "compass", or null for anything else. */
  String kindOf(ItemStack it) {
    if (it == null || !it.hasItemMeta()) return null;
    return it.getItemMeta().getPersistentDataContainer().get(kitKey, PersistentDataType.STRING);
  }

  /** The book in the first hotbar slot and the compass in the second, unless the person has them already. */
  private void handOut(Player p) {
    boolean book = false, compass = false;
    for (ItemStack it : p.getInventory().getContents()) {
      String k = kindOf(it);
      book |= "book".equals(k);
      compass |= "compass".equals(k);
    }
    if (!book) give(p, 0, book());
    if (!compass) give(p, 1, compass());
  }

  private void give(Player p, int slot, ItemStack it) {
    ItemStack there = p.getInventory().getItem(slot);
    if (there == null || there.getType().isAir()) p.getInventory().setItem(slot, it);
    else p.getInventory().addItem(it);
  }

  /** A person is in the run (or came back): the kit, the sidebar, the labels, the bar. */
  void join(Player p) {
    handOut(p);
    Scoreboard sb = Bukkit.getScoreboardManager().getNewScoreboard();
    Objective o = sb.registerNewObjective("simkit", Criteria.DUMMY, Component.text("Your day", NamedTextColor.GOLD, TextDecoration.BOLD));
    o.setDisplaySlot(DisplaySlot.SIDEBAR);
    o.numberFormat(NumberFormat.blank());
    for (int i = 0; i < LINES.length; i++) o.getScore(LINES[i]).setScore(LINES.length - i);
    boards.put(p.getName(), sb);
    p.setScoreboard(sb);
    for (UUID id : labels) {
      Entity e = Bukkit.getEntity(id);
      if (e != null) p.showEntity(kit, e);
    }
    if (kit.period != null) p.showBossBar(bar);
    update(p);
  }

  @EventHandler
  public void onJoin(PlayerJoinEvent e) { if (kit.isPerson(e.getPlayer())) join(e.getPlayer()); }

  @EventHandler
  public void onQuit(PlayerQuitEvent e) { boards.remove(e.getPlayer().getName()); }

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
      line(o, "period", "Now: ", s.period, NamedTextColor.YELLOW);
      line(o, "room", "You are in: ", s.room, NamedTextColor.WHITE);
      line(o, "goto", "Compass: ", to == null ? "-" : Menus.words(to.name()), NamedTextColor.AQUA);
      line(o, "role", "Role: ", s.role, NamedTextColor.GRAY);
    }
    if (to != null) p.setCompassTarget(to.entry());
  }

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

  /** Every second: the bar counts the period down. */
  void tick() {
    SimKit.Period pd = kit.period;
    if (pd == null) return;
    long left = pd.seconds() <= 0 ? 0 : Math.max(0, pd.seconds() - (System.currentTimeMillis() - pd.startMillis()) / 1000);
    bar.progress(pd.seconds() <= 0 ? 1f : (float) left / pd.seconds());
    bar.name(Component.text(pd.title() + (pd.seconds() > 0 ? "  ·  " + left / 60 + ":" + String.format("%02d", left % 60) + " left" : "")));
    bar.color(pd.seconds() > 0 && left <= 10 ? BossBar.Color.RED : BossBar.Color.YELLOW);
  }

  // --- labels over the rooms' doors

  /** A floating label, shown to people only: agents' clients never receive it. */
  void label(Location at, String text) {
    TextDisplay d = at.getWorld().spawn(at, TextDisplay.class, t -> {
      t.text(Component.text(text, NamedTextColor.WHITE));
      t.setBillboard(Display.Billboard.CENTER);
      t.setBackgroundColor(Color.fromARGB(150, 0, 0, 0));
      t.setShadowed(true);
      t.setVisibleByDefault(false);
      t.addScoreboardTag(LABEL_TAG);
    });
    labels.add(d.getUniqueId());
    for (Player p : people()) p.showEntity(kit, d);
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
      p.setCompassTarget(p.getWorld().getSpawnLocation());
      p.closeInventory();
    }
    boards.clear();
    for (UUID id : labels) {
      Entity e = Bukkit.getEntity(id);
      if (e != null) e.remove();
    }
    labels.clear();
  }
}
