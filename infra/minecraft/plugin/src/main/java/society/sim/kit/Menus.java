package society.sim.kit;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.format.TextDecoration;
import org.bukkit.Bukkit;
import org.bukkit.GameMode;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.block.Action;
import org.bukkit.event.inventory.InventoryClickEvent;
import org.bukkit.event.inventory.InventoryDragEvent;
import org.bukkit.event.player.PlayerDropItemEvent;
import org.bukkit.event.player.PlayerInteractEntityEvent;
import org.bukkit.event.player.PlayerInteractEvent;
import org.bukkit.inventory.EquipmentSlot;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.InventoryHolder;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;
import org.bukkit.inventory.meta.SkullMeta;

/**
 * The student book's chest menus: actions (pay, shop, talk to one person, help, hiding the screen) and, with a team project,
 * its page and giving pieces to a teammate; what a person needs to know now is on the screen (Hud). A click that acts sends the `!` line a person could type; the engine
 * answers on the action bar, or in chat when it is long.
 */
final class Menus implements Listener {
  private static final int[] AMOUNTS = {1, 2, 3, 5, 10};
  private final SimKit kit;

  Menus(SimKit kit) { this.kit = kit; }

  /**
   * A chest menu: its buttons packed from the top-left corner in reading order, no gaps, in as many rows as they
   * need (Álvaro, 2026-12-21); what each slot does when clicked.
   */
  static final class Menu implements InventoryHolder {
    static final int MAX = 54;
    final String title;
    final List<ItemStack> icons = new ArrayList<>();
    final Map<Integer, Consumer<Player>> actions = new HashMap<>();
    Inventory inv;
    Menu(String title) { this.title = title; }
    /** The next button; null onClick: shown, does nothing. Past a full chest it is left out. */
    void add(ItemStack icon, Consumer<Player> onClick) {
      if (icons.size() >= MAX) return;
      if (onClick != null) actions.put(icons.size(), onClick);
      icons.add(icon);
    }
    static int rows(int buttons) { return Math.max(1, Math.min(6, (buttons + 8) / 9)); }
    @Override public Inventory getInventory() { return inv; }
  }

  /** "classroom-1" as "Classroom 1". */
  static String words(String name) {
    String w = name.replace('-', ' ');
    return Character.toUpperCase(w.charAt(0)) + w.substring(1);
  }

  private static ItemStack icon(Material m, Component name, List<Component> lore) {
    ItemStack it = new ItemStack(m);
    ItemMeta meta = it.getItemMeta();
    meta.displayName(name.decoration(TextDecoration.ITALIC, false));
    meta.lore(lore.stream().map(c -> c.colorIfAbsent(NamedTextColor.GRAY).decoration(TextDecoration.ITALIC, false)).toList());
    it.setItemMeta(meta);
    return it;
  }

  private static Component t(String s) { return Component.text(s); }
  private static Component title(String s, NamedTextColor c) { return Component.text(s, c); }

  private void show(Player p, Menu m) {
    m.inv = Bukkit.createInventory(m, Menu.rows(m.icons.size()) * 9, Component.text(m.title));
    for (int i = 0; i < m.icons.size(); i++) m.inv.setItem(i, m.icons.get(i));
    p.openInventory(m.inv);
  }

  /** The last button: back to the book. */
  private void back(Menu m) { m.add(icon(Material.ARROW, t("Back"), List.of()), this::main); }

  /** Sends the line, closes the menu. */
  private Consumer<Player> send(String line) {
    return p -> { kit.send(p, line); p.closeInventory(); };
  }

  // --- the menus

  void main(Player p) {
    Menu m = new Menu("Student book");
    SimKit.State s = kit.state(p.getName());
    if (s.team != null) m.add(icon(Material.CRAFTING_TABLE, title("My project", NamedTextColor.GREEN),
      List.of(t(s.team), t("Who holds which piece, what is next;"), t("give your pieces to a teammate"))), this::project);
    if (s.team != null) m.add(icon(Material.BOOKSHELF, title("Study at the shelf", NamedTextColor.AQUA),
      List.of(t("In the library: this quest's recipe and the"), t("next one, and where each material is"), t("in the grounds; or right-click a bookshelf"))), send("!study"));
    if (s.meal) m.add(icon(Material.BREAD, title("Take a meal", NamedTextColor.GOLD),
      List.of(t("Lunch is served here, once each lunch;"), t("it fills your food bar"))), send("!eat"));
    String with = kit.talkingTo.get(p.getName());
    if (with == null) m.add(icon(Material.FEATHER, title("Talk to…", NamedTextColor.LIGHT_PURPLE),
      List.of(t(s.team != null ? "Your team, or one person near you:" : "One person near you: what you type"), t(s.team != null ? "what you type goes to them only" : "then goes to them only"))), this::talkWho);
    else m.add(icon(Material.BELL, title("Talk to everyone", NamedTextColor.WHITE),
      List.of(t("You talk to " + SimKit.talkWords(with) + " now;"), t("typing /all does the same"))), x -> { x.closeInventory(); kit.endTalk(x, "Talking to " + SimKit.talkWords(with) + " ended"); });
    m.add(icon(Material.GOLD_NUGGET, title("Pay someone", NamedTextColor.GOLD),
      List.of(t("People within " + (int) kit.radius + " blocks of you"))), this::pay);
    m.add(icon(Material.EMERALD, title("Shop", NamedTextColor.GREEN), List.of(t("What the World sells"))), this::shop);
    m.add(icon(Material.NAME_TAG, title("My role", NamedTextColor.LIGHT_PURPLE),
      List.of(t("Your role and what it may do now, in chat"))), send("!role"));
    m.add(icon(Material.WRITABLE_BOOK, title("Help", NamedTextColor.WHITE),
      List.of(t("How to play, the rules and the places, in chat;"), t("right-click the compass to point it to a room"))), send("!help"));
    m.add(icon(Material.SPYGLASS, title("Hide or show the screen", NamedTextColor.GRAY),
      List.of(t("Your schedule and your profile;"), t("typing /hud does the same"))), x -> { x.closeInventory(); kit.hud.toggle(x); });
    show(p, m);
  }

  /** The team first (a team project), then everyone within talking distance, nearest first: a click and what you type goes to them only. */
  void talkWho(Player p) {
    Menu m = new Menu("Talk to whom?");
    SimKit.State s = kit.state(p.getName());
    if (s.team != null) m.add(icon(Material.CRAFTING_TABLE, title("My team", NamedTextColor.GREEN),
      List.of(t(String.join(", ", s.mates)), t("Each line goes to each of them as a whisper"))), x -> { x.closeInventory(); kit.talk(x, SimKit.TEAM); });
    List<Player> near = near(p, SimKit.TALK_BLOCKS);
    if (near.isEmpty() && s.team == null) m.add(icon(Material.BARRIER, title("Nobody is near enough", NamedTextColor.RED),
      List.of(t("Walk within " + (int) SimKit.TALK_BLOCKS + " blocks of someone"))), null);
    for (int i = 0; i < Math.min(near.size(), 45); i++) {
      Player o = near.get(i);
      m.add(head(o, "Talk to " + o.getName(), Math.round(o.getLocation().distance(p.getLocation())) + " blocks away"), x -> { x.closeInventory(); kit.talk(x, o.getName()); });
    }
    back(m);
    show(p, m);
  }

  /** Right-clicked with the book: talk to them, pay them, or give them your project pieces. */
  void someone(Player p, Player o) {
    String n = o.getName();
    Menu m = new Menu(n);
    m.add(icon(Material.WRITABLE_BOOK, title("Talk to " + n, NamedTextColor.LIGHT_PURPLE),
      List.of(t("What you type goes to " + n + " only,"), t("until /all or you walk away"))), x -> { x.closeInventory(); kit.talk(x, n); });
    if (kit.state(p.getName()).mates.contains(n)) m.add(icon(Material.CRAFTING_TABLE, title("Talk to my team", NamedTextColor.GREEN),
      List.of(t("What you type goes to every teammate,"), t("until /all"))), x -> { x.closeInventory(); kit.talk(x, SimKit.TEAM); });
    m.add(icon(Material.GOLD_NUGGET, title("Pay " + n, NamedTextColor.GOLD), List.of(t("Choose how much"))), x -> amount(x, n));
    m.add(icon(Material.CRAFTING_TABLE, title("Give to " + n, NamedTextColor.GREEN),
      List.of(t("Every piece of the project you hold"))), send("!give " + n));
    show(p, m);
  }

  private List<Player> near(Player p, double blocks) {
    Location me = p.getLocation();
    List<Player> out = new ArrayList<>();
    for (Player o : Bukkit.getOnlinePlayers())
      if (o != p && o.getWorld() == p.getWorld() && o.getGameMode() != GameMode.SPECTATOR && o.getLocation().distance(me) <= blocks) out.add(o);
    out.sort(Comparator.comparingDouble(o -> o.getLocation().distance(me)));
    return out;
  }

  private static ItemStack head(Player o, String name, String lore) {
    ItemStack head = icon(Material.PLAYER_HEAD, title(name, NamedTextColor.GOLD), List.of(t(lore)));
    SkullMeta sm = (SkullMeta) head.getItemMeta();
    sm.setOwningPlayer(o);
    head.setItemMeta(sm);
    return head;
  }

  /** Everyone within the pay radius, nearest first. */
  void pay(Player p) {
    Location me = p.getLocation();
    List<Player> near = near(p, kit.radius);
    Menu m = new Menu("Pay whom?");
    if (near.isEmpty()) m.add(icon(Material.BARRIER, title("Nobody is near enough", NamedTextColor.RED),
      List.of(t("Walk within " + (int) kit.radius + " blocks of someone"), t("or right-click them with the book"))), null);
    for (int i = 0; i < Math.min(near.size(), 45); i++) {
      Player o = near.get(i);
      m.add(head(o, o.getName(), Math.round(o.getLocation().distance(me)) + " blocks away"), x -> amount(x, o.getName()));
    }
    back(m);
    show(p, m);
  }

  /** The team project's page, and a teammate's head to click to give them your pieces. */
  void project(Player p) {
    SimKit.State s = kit.state(p.getName());
    Menu m = new Menu("My project");
    List<Component> page = new ArrayList<>();
    for (String line : s.project) for (String part : wrap(line, 40)) page.add(t(part));
    m.add(icon(Material.WRITABLE_BOOK, title(s.team == null ? "No team" : s.team, NamedTextColor.GREEN), page), null);
    for (int i = 0; i < Math.min(s.mates.size(), 7); i++) {
      String mate = s.mates.get(i);
      ItemStack head = icon(Material.PLAYER_HEAD, title("Give your pieces to " + mate, NamedTextColor.GOLD),
        List.of(t("Every piece of the project you hold,"), t("if " + mate + " is within " + (int) kit.radius + " blocks")));
      Player o = Bukkit.getPlayerExact(mate);
      if (o != null) { SkullMeta sm = (SkullMeta) head.getItemMeta(); sm.setOwningPlayer(o); head.setItemMeta(sm); }
      m.add(head, send("!give " + mate));
    }
    if (s.team != null) m.add(icon(Material.CLOCK, title("Start this quest over", NamedTextColor.RED),
      List.of(t("What your team made from the pieces"), t("is taken back, and the pieces are"), t("handed out again. Once each period."))), send("!restart"));
    back(m);
    show(p, m);
  }

  /** A line cut at spaces into pieces of at most `width` characters, for an icon's lore. */
  static List<String> wrap(String line, int width) {
    List<String> out = new ArrayList<>();
    StringBuilder cur = new StringBuilder();
    for (String w : line.split(" ")) {
      if (cur.length() > 0 && cur.length() + 1 + w.length() > width) { out.add(cur.toString()); cur.setLength(0); }
      if (cur.length() > 0) cur.append(' ');
      cur.append(w);
    }
    if (cur.length() > 0) out.add(cur.toString());
    return out;
  }

  void amount(Player p, String to) {
    Menu m = new Menu("Pay " + to + " how much?");
    for (int i = 0; i < AMOUNTS.length; i++) {
      int n = AMOUNTS[i];
      ItemStack it = icon(Material.GOLD_NUGGET, title(n + " " + kit.currency, NamedTextColor.GOLD), List.of(t("Pay " + to + " " + n + " " + kit.currency)));
      it.setAmount(n);
      m.add(it, send("!pay " + to + " " + n));
    }
    back(m);
    show(p, m);
  }

  void shop(Player p) {
    Menu m = new Menu("Shop");
    if (kit.shop.isEmpty()) m.add(icon(Material.BARRIER, title("Nothing is for sale here", NamedTextColor.RED), List.of()), null);
    for (var e : kit.shop.entrySet())
      m.add(icon(Material.PAPER, title(words(e.getKey()), NamedTextColor.GREEN),
        List.of(t(e.getValue() + " " + kit.currency), t("Click to buy"))), send("!buy " + e.getKey()));
    back(m);
    show(p, m);
  }

  /** The compass's menu, right-clicked: every room, a click points the compass (and its trail) there until the next period. */
  void whereIs(Player p) {
    Menu m = new Menu("Where is…");
    if (kit.rooms.isEmpty()) m.add(icon(Material.BARRIER, title("No named rooms in this run", NamedTextColor.RED), List.of()), null);
    List<SimKit.Room> rooms = new ArrayList<>(kit.rooms.values());
    rooms.sort(Comparator.comparing(SimKit.Room::name));
    for (int i = 0; i < Math.min(rooms.size(), 45); i++) {
      SimKit.Room r = rooms.get(i);
      List<Component> lore = new ArrayList<>(List.of(t(directions(p, r))));
      if (!r.storey().equals("-")) lore.add(t("floor " + r.storey()));
      m.add(icon(roomIcon(r.name()), title(words(r.name()), NamedTextColor.AQUA), lore), send("!goto " + r.name()));
    }
    m.add(icon(Material.CLOCK, title("Back to my period", NamedTextColor.YELLOW),
      List.of(t("The compass points where your period is"), t("again (your dorm at night)"))), send("!goto"));
    show(p, m);
  }

  private static String directions(Player p, SimKit.Room r) {
    Location me = p.getLocation(), to = r.entry();
    double dx = to.getX() - me.getX(), dz = to.getZ() - me.getZ(), d = Math.hypot(dx, dz);
    if (d < 3) return "you are here";
    String[] dirs = {"south", "south-west", "west", "north-west", "north", "north-east", "east", "south-east"};
    int i = (int) Math.round(Math.toDegrees(Math.atan2(-dx, dz)) / 45.0);
    return Math.round(d) + " blocks " + dirs[((i % 8) + 8) % 8];
  }

  private static Material roomIcon(String name) {
    if (name.startsWith("dorm")) return Material.RED_BED;
    if (name.startsWith("classroom") || name.startsWith("lecture")) return Material.LECTERN;
    if (name.startsWith("library")) return Material.BOOKSHELF;
    if (name.startsWith("canteen")) return Material.BREAD;
    if (name.startsWith("hall")) return Material.BELL;
    return Material.OAK_DOOR;
  }

  static boolean isShelf(Material m) {
    return m == Material.BOOKSHELF || m == Material.CHISELED_BOOKSHELF || m == Material.LECTERN;
  }

  // --- the clicks

  @EventHandler
  public void onUse(PlayerInteractEvent e) {
    if (e.getHand() != EquipmentSlot.HAND || !kit.isPerson(e.getPlayer())) return;
    if (e.getAction() != Action.RIGHT_CLICK_AIR && e.getAction() != Action.RIGHT_CLICK_BLOCK) return;
    // A bookshelf or lectern is the library's shelf of recipe books: the engine says whether this one is.
    if (e.getAction() == Action.RIGHT_CLICK_BLOCK && e.getClickedBlock() != null && isShelf(e.getClickedBlock().getType())) {
      e.setCancelled(true);
      kit.send(e.getPlayer(), "!study");
      return;
    }
    String k = kit.hud.kindOf(e.getItem());
    if (k == null) return;
    e.setCancelled(true);
    if (k.equals("book")) main(e.getPlayer());
    else {
      SimKit.Room r = kit.target(e.getPlayer().getName());
      whereIs(e.getPlayer());
      kit.chat.notice(e.getPlayer(), Component.text(r == null
        ? "Your compass points nowhere now: go where you like."
        : "Your compass points to " + words(r.name()) + ": " + directions(e.getPlayer(), r) + (r.storey().equals("-") ? "" : ", floor " + r.storey()) + ".", NamedTextColor.AQUA));
    }
  }

  /** Right-click someone with the book: talk to them, pay them, give them your pieces; again while talking to them, stop. */
  @EventHandler
  public void onUseOn(PlayerInteractEntityEvent e) {
    if (e.getHand() != EquipmentSlot.HAND || !kit.isPerson(e.getPlayer()) || !(e.getRightClicked() instanceof Player o)) return;
    if (!"book".equals(kit.hud.kindOf(e.getPlayer().getInventory().getItemInMainHand()))) return;
    e.setCancelled(true);
    if (o.getName().equals(kit.talkingTo.get(e.getPlayer().getName()))) kit.endTalk(e.getPlayer(), "Talking to " + o.getName() + " ended");
    else someone(e.getPlayer(), o);
  }

  @EventHandler
  public void onClick(InventoryClickEvent e) {
    if (!(e.getWhoClicked() instanceof Player p)) return;
    if (e.getView().getTopInventory().getHolder() instanceof Menu m) {
      e.setCancelled(true);
      if (e.getRawSlot() < m.inv.getSize()) {
        Consumer<Player> a = m.actions.get(e.getRawSlot());
        if (a != null) Bukkit.getScheduler().runTask(kit, () -> a.accept(p));
      }
      return;
    }
    // The kit stays with its person: not into a chest, not onto the ground, not into the crafting grid (where the
    // inventory no longer holds it and the kit would hand out another).
    if (!kit.isPerson(p)) return;
    boolean kitItem = kit.hud.kindOf(e.getCurrentItem()) != null || kit.hud.kindOf(e.getCursor()) != null
      || (e.getClick() == org.bukkit.event.inventory.ClickType.NUMBER_KEY
          && kit.hud.kindOf(p.getInventory().getItem(e.getHotbarButton())) != null);
    boolean ownInventory = e.getView().getTopInventory().getType() == org.bukkit.event.inventory.InventoryType.CRAFTING;
    if (kitItem && (!ownInventory || e.getRawSlot() < e.getView().getTopInventory().getSize())) e.setCancelled(true);
  }

  @EventHandler
  public void onDrag(InventoryDragEvent e) {
    if (e.getView().getTopInventory().getHolder() instanceof Menu) e.setCancelled(true);
    else if (kit.hud.kindOf(e.getOldCursor()) != null
      && e.getRawSlots().stream().anyMatch(s -> s < e.getView().getTopInventory().getSize())) e.setCancelled(true);
  }

  @EventHandler
  public void onDrop(PlayerDropItemEvent e) {
    if (kit.hud.kindOf(e.getItemDrop().getItemStack()) != null) e.setCancelled(true);
  }
}
