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
 * The student book's chest menus: actions (pay, shop, where is…, help, hiding the screen) and, with a team project,
 * its page and giving pieces to a teammate; what a person needs to know now is on the screen (Hud). A click that acts sends the `!` line a person could type; the engine
 * answers on the action bar, or in chat when it is long.
 */
final class Menus implements Listener {
  private static final int[] AMOUNTS = {1, 2, 3, 5, 10};
  private final SimKit kit;

  Menus(SimKit kit) { this.kit = kit; }

  /** A chest menu: what each slot does when clicked. */
  static final class Menu implements InventoryHolder {
    final Map<Integer, Consumer<Player>> actions = new HashMap<>();
    Inventory inv;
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

  private Menu open(Player p, int rows, String title) {
    Menu m = new Menu();
    m.inv = Bukkit.createInventory(m, rows * 9, Component.text(title));
    return m;
  }

  private void put(Menu m, int slot, ItemStack icon, Consumer<Player> onClick) {
    m.inv.setItem(slot, icon);
    if (onClick != null) m.actions.put(slot, onClick);
  }

  private void back(Menu m) {
    put(m, m.inv.getSize() - 5, icon(Material.ARROW, t("Back"), List.of()), this::main);
  }

  /** Sends the line, closes the menu. */
  private Consumer<Player> send(String line) {
    return p -> { kit.send(p, line); p.closeInventory(); };
  }

  // --- the menus

  void main(Player p) {
    Menu m = open(p, 3, "Student book");
    put(m, 10, icon(Material.GOLD_NUGGET, title("Pay someone", NamedTextColor.GOLD),
      List.of(t("People within " + (int) kit.radius + " blocks of you"))), this::pay);
    put(m, 12, icon(Material.EMERALD, title("Shop", NamedTextColor.GREEN),
      List.of(t("What the World sells"))), this::shop);
    put(m, 14, icon(Material.COMPASS, title("Where is…", NamedTextColor.AQUA),
      List.of(t(kit.teleport ? "Go to a room at once" : "Point your compass to a room"))), this::whereIs);
    put(m, 16, icon(Material.WRITABLE_BOOK, title("Help", NamedTextColor.WHITE),
      List.of(t("The rules and the places, in chat"))), send("!help"));
    SimKit.State s = kit.state(p.getName());
    if (s.team != null) put(m, 4, icon(Material.CRAFTING_TABLE, title("My project", NamedTextColor.GREEN),
      List.of(t(s.team), t("Who holds which piece, what is next;"), t("give your pieces to a teammate"))), this::project);
    put(m, 22, icon(Material.SPYGLASS, title("Hide or show the screen", NamedTextColor.GRAY),
      List.of(t("The schedule on the left and your profile"), t("on the right; typing /hud does the same"))), x -> { x.closeInventory(); kit.hud.toggle(x); });
    p.openInventory(m.inv);
  }

  /** Everyone within the pay radius, nearest first. */
  void pay(Player p) {
    Location me = p.getLocation();
    List<Player> near = new ArrayList<>();
    for (Player o : Bukkit.getOnlinePlayers())
      if (o != p && o.getWorld() == p.getWorld() && o.getGameMode() != GameMode.SPECTATOR && o.getLocation().distance(me) <= kit.radius) near.add(o);
    near.sort(Comparator.comparingDouble(o -> o.getLocation().distance(me)));
    Menu m = open(p, 6, "Pay whom?");
    if (near.isEmpty()) put(m, 22, icon(Material.BARRIER, title("Nobody is near enough", NamedTextColor.RED),
      List.of(t("Walk within " + (int) kit.radius + " blocks of someone"), t("or right-click them with the book"))), null);
    for (int i = 0; i < Math.min(near.size(), 45); i++) {
      Player o = near.get(i);
      ItemStack head = icon(Material.PLAYER_HEAD, title(o.getName(), NamedTextColor.GOLD),
        List.of(t(Math.round(o.getLocation().distance(me)) + " blocks away")));
      SkullMeta sm = (SkullMeta) head.getItemMeta();
      sm.setOwningPlayer(o);
      head.setItemMeta(sm);
      put(m, i, head, x -> amount(x, o.getName()));
    }
    back(m);
    p.openInventory(m.inv);
  }

  /** The team project's page, and a teammate's head to click to give them your pieces. */
  void project(Player p) {
    SimKit.State s = kit.state(p.getName());
    Menu m = open(p, 3, "My project");
    List<Component> page = new ArrayList<>();
    for (String line : s.project) for (String part : wrap(line, 40)) page.add(t(part));
    put(m, 4, icon(Material.WRITABLE_BOOK, title(s.team == null ? "No team" : s.team, NamedTextColor.GREEN), page), null);
    for (int i = 0; i < Math.min(s.mates.size(), 7); i++) {
      String mate = s.mates.get(i);
      ItemStack head = icon(Material.PLAYER_HEAD, title("Give your pieces to " + mate, NamedTextColor.GOLD),
        List.of(t("Every piece of the project you hold,"), t("if " + mate + " is within " + (int) kit.radius + " blocks")));
      Player o = Bukkit.getPlayerExact(mate);
      if (o != null) { SkullMeta sm = (SkullMeta) head.getItemMeta(); sm.setOwningPlayer(o); head.setItemMeta(sm); }
      put(m, 10 + i, head, send("!give " + mate));
    }
    back(m);
    p.openInventory(m.inv);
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
    Menu m = open(p, 3, "Pay " + to + " how much?");
    for (int i = 0; i < AMOUNTS.length; i++) {
      int n = AMOUNTS[i];
      ItemStack it = icon(Material.GOLD_NUGGET, title(n + " " + kit.currency, NamedTextColor.GOLD), List.of(t("Pay " + to + " " + n + " " + kit.currency)));
      it.setAmount(n);
      put(m, 11 + i, it, send("!pay " + to + " " + n));
    }
    back(m);
    p.openInventory(m.inv);
  }

  void shop(Player p) {
    Menu m = open(p, 3, "Shop");
    if (kit.shop.isEmpty()) put(m, 13, icon(Material.BARRIER, title("Nothing is for sale here", NamedTextColor.RED), List.of()), null);
    int i = 10;
    for (var e : kit.shop.entrySet())
      put(m, i++, icon(Material.PAPER, title(words(e.getKey()), NamedTextColor.GREEN),
        List.of(t(e.getValue() + " " + kit.currency), t("Click to buy"))), send("!buy " + e.getKey()));
    back(m);
    p.openInventory(m.inv);
  }

  void whereIs(Player p) {
    Menu m = open(p, 6, "Where is…");
    if (kit.rooms.isEmpty()) put(m, 22, icon(Material.BARRIER, title("No named rooms in this run", NamedTextColor.RED), List.of()), null);
    List<SimKit.Room> rooms = new ArrayList<>(kit.rooms.values());
    rooms.sort(Comparator.comparing(SimKit.Room::name));
    for (int i = 0; i < Math.min(rooms.size(), 45); i++) {
      SimKit.Room r = rooms.get(i);
      List<Component> lore = new ArrayList<>(List.of(t(directions(p, r))));
      if (!r.storey().equals("-")) lore.add(t("floor " + r.storey()));
      put(m, i, icon(roomIcon(r.name()), title(words(r.name()), NamedTextColor.AQUA), lore), send("!goto " + r.name()));
    }
    back(m);
    p.openInventory(m.inv);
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

  // --- the clicks

  @EventHandler
  public void onUse(PlayerInteractEvent e) {
    if (e.getHand() != EquipmentSlot.HAND || !kit.isPerson(e.getPlayer())) return;
    if (e.getAction() != Action.RIGHT_CLICK_AIR && e.getAction() != Action.RIGHT_CLICK_BLOCK) return;
    String k = kit.hud.kindOf(e.getItem());
    if (k == null) return;
    e.setCancelled(true);
    if (k.equals("book")) main(e.getPlayer());
    else {
      SimKit.Room r = kit.target(e.getPlayer().getName());
      e.getPlayer().sendActionBar(Component.text(r == null
        ? "Your compass points nowhere now: go where you like."
        : "Your compass points to " + words(r.name()) + ": " + directions(e.getPlayer(), r) + (r.storey().equals("-") ? "" : ", floor " + r.storey()) + ".", NamedTextColor.AQUA));
    }
  }

  /** Right-click someone with the book: pay them. */
  @EventHandler
  public void onUseOn(PlayerInteractEntityEvent e) {
    if (e.getHand() != EquipmentSlot.HAND || !kit.isPerson(e.getPlayer()) || !(e.getRightClicked() instanceof Player o)) return;
    if (!"book".equals(kit.hud.kindOf(e.getPlayer().getInventory().getItemInMainHand()))) return;
    e.setCancelled(true);
    amount(e.getPlayer(), o.getName());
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
    // The kit stays with its person: not into a chest, not onto the ground.
    if (kit.isPerson(p) && (kit.hud.kindOf(e.getCurrentItem()) != null || kit.hud.kindOf(e.getCursor()) != null)
      && e.getView().getTopInventory().getType() != org.bukkit.event.inventory.InventoryType.CRAFTING) e.setCancelled(true);
  }

  @EventHandler
  public void onDrag(InventoryDragEvent e) {
    if (e.getView().getTopInventory().getHolder() instanceof Menu) e.setCancelled(true);
  }

  @EventHandler
  public void onDrop(PlayerDropItemEvent e) {
    if (kit.hud.kindOf(e.getItemDrop().getItemStack()) != null) e.setCancelled(true);
  }
}
