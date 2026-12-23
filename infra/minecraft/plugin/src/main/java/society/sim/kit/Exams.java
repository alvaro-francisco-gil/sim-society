package society.sim.kit;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.inventory.InventoryType;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.ItemStack;

/**
 * People at an exam (src/world/minecraft/exam-room.ts). A person can move, drop and pick up things at any moment, so they are
 * put at their pad, and back, in one step here, never slot by slot over RCON: what they hold, wear, have on the cursor and
 * in the crafting grid is kept while they are away. One who is offline when sent back gets it all on joining, also after
 * the run, for as long as the server is up. `simkit exam on|off`: while on, no person's words reach anyone (Chat).
 * `off`, and `simkit clear` at a run's start, also send back whoever is still away: a killed run leaves nobody at a pad.
 */
final class Exams implements Listener {
  private record Kept(Location at, ItemStack[] contents, List<ItemStack> loose, boolean[] due) {}

  /** The first hotbar slots are the book's and the compass's (Hud). */
  private static final int FIRST_SLOT = 2;

  private final SimKit kit;
  private final Map<String, Kept> kept = new HashMap<>();
  volatile boolean on;

  Exams(SimKit kit) { this.kit = kit; }

  String command(String[] args) {
    switch (args[0]) {
      case "on" -> on = true;
      case "off" -> over();
      case "seat" -> { return seat(args[1], Double.parseDouble(args[2]), Double.parseDouble(args[3]), Double.parseDouble(args[4]), Integer.parseInt(args[5]), Arrays.copyOfRange(args, 6, args.length)); }
      case "back" -> { return back(args[1]); }
      default -> throw new IllegalArgumentException("exam on|off|seat <name> <x> <y> <z> <count> <block>...|back <name>");
    }
    return "ok";
  }

  /** At the pad, facing north to it, with `count` of each block and nothing else; "absent" when they are not here to be moved. */
  private String seat(String name, double x, double y, double z, int count, String[] blocks) {
    Player p = Bukkit.getPlayerExact(name);
    if (p == null || p.isDead() || kept.containsKey(name)) return "absent";
    ItemStack[] stacks = Arrays.stream(blocks).map(b -> {
      Material m = Material.matchMaterial(b);
      if (m == null) throw new IllegalArgumentException("no block called " + b);
      return new ItemStack(m, count);
    }).toArray(ItemStack[]::new);
    List<ItemStack> loose = new ArrayList<>();
    add(loose, p.getItemOnCursor());
    p.setItemOnCursor(null);
    Inventory top = p.getOpenInventory().getTopInventory();
    // The 2x2 grid's result is not theirs yet; what lies in a table's grid comes back as Minecraft gives it, on closing.
    if (top.getType() == InventoryType.CRAFTING) for (int i = 1; i < top.getSize(); i++) { add(loose, top.getItem(i)); top.setItem(i, null); }
    p.closeInventory();
    kept.put(name, new Kept(p.getLocation(), copy(p.getInventory().getContents()), loose, new boolean[1]));
    p.getInventory().clear();
    for (int i = 0; i < stacks.length; i++) p.getInventory().setItem(FIRST_SLOT + i, stacks[i]);
    p.teleport(new Location(p.getWorld(), x, y, z, 180, 40));
    return "ok";
  }

  /** Back where they stood with what they had: "ok", "later" for one who is offline, "none" for one who was not seated. */
  private String back(String name) {
    Kept k = kept.get(name);
    if (k == null) return "none";
    Player p = Bukkit.getPlayerExact(name);
    if (p == null || p.isDead()) { k.due()[0] = true; return "later"; }
    giveBack(p, k);
    return "ok";
  }

  /** No exam is on: everyone still away is sent back. */
  void over() {
    on = false;
    for (String n : List.copyOf(kept.keySet())) back(n);
  }

  private void giveBack(Player p, Kept k) {
    kept.remove(p.getName());
    p.setItemOnCursor(null);
    p.closeInventory();
    p.getInventory().clear();
    p.getInventory().setContents(k.contents());
    // The run is over and its kit taken back: the book and compass they were seated with go too.
    if (!kit.isPerson(p)) for (ItemStack it : p.getInventory().getContents()) if (kit.hud.kindOf(it) != null) p.getInventory().remove(it);
    p.teleport(k.at());
    for (ItemStack it : k.loose()) for (ItemStack left : p.getInventory().addItem(it).values()) p.getWorld().dropItem(k.at(), left);
  }

  /** Before the kit hands out its own (Hud), so nobody holds two books. */
  @EventHandler(priority = EventPriority.LOWEST)
  public void onJoin(PlayerJoinEvent e) {
    Kept k = kept.get(e.getPlayer().getName());
    if (k != null && k.due()[0]) giveBack(e.getPlayer(), k);
  }

  /** The server stops: whoever is still here leaves with their own things. */
  void close() {
    for (String n : List.copyOf(kept.keySet())) { Player p = Bukkit.getPlayerExact(n); if (p != null) giveBack(p, kept.get(n)); }
  }

  private static void add(List<ItemStack> to, ItemStack it) { if (it != null && !it.getType().isAir()) to.add(it.clone()); }

  static ItemStack[] copy(ItemStack[] from) { return Arrays.stream(from).map(it -> it == null ? null : it.clone()).toArray(ItemStack[]::new); }
}
