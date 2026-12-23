package society.sim.kit;

import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.Material;
import org.bukkit.block.Block;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.block.BlockBreakEvent;
import org.bukkit.event.block.BlockDamageEvent;
import org.bukkit.event.block.BlockPlaceEvent;
import org.bukkit.inventory.ItemStack;

/**
 * Gathering in the grounds (src/world/grounds.ts), for every player of a run, agent or person: no block on a building's
 * footprint breaks (walls, floors, furniture, roof), a grounds block (stone, ores, logs, cane, sand) breaks at once by
 * hand and its item (stone: cobblestone) goes straight into the breaker's inventory, so gathering needs no tool and no
 * drop is chased, and no block is placed but on an exam's pads (src/world/minecraft/exam-room.ts), where blocks are laid
 * and taken up as in plain Minecraft. Around those slots (the pad's ground, its barrels, a person's walls) nothing breaks or is
 * laid, grounds or not: a person would dig their way out, or fall. The engine sets it
 * over RCON: `simkit grounds building <x1> <z1> <x2> <z2>`, `simkit grounds drop <block> <item>`,
 * `simkit grounds pad <x1> <y1> <z1> <x2> <y2> <z2>`, `simkit grounds on`,
 * and `simkit grounds off` at the run's end. It outlives `simkit clear`, which the people's kit sends at its own start.
 */
final class Grounds implements Listener {
  /** x1, z1, x2, z2 of each building, inclusive. */
  private final List<int[]> buildings = new CopyOnWriteArrayList<>();
  /** x1, y1, z1, x2, y2, z2 of each exam pad's slots, inclusive. */
  private final List<int[]> pads = new CopyOnWriteArrayList<>();
  private final Map<Material, Material> drops = new ConcurrentHashMap<>();
  private volatile boolean on;
  /** A short reply on the player's action bar, beside a person's chat label (ChatBar). */
  private final java.util.function.BiConsumer<org.bukkit.entity.Player, Component> tell;

  Grounds(java.util.function.BiConsumer<org.bukkit.entity.Player, Component> tell) { this.tell = tell; }

  String command(String[] args) {
    switch (args[0]) {
      case "off" -> { on = false; buildings.clear(); pads.clear(); drops.clear(); }
      case "on" -> on = true;
      case "building" -> buildings.add(new int[] { Integer.parseInt(args[1]), Integer.parseInt(args[2]), Integer.parseInt(args[3]), Integer.parseInt(args[4]) });
      case "pad" -> pads.add(java.util.stream.IntStream.rangeClosed(1, 6).map(i -> Integer.parseInt(args[i])).toArray());
      case "drop" -> drops.put(material(args[1]), material(args[2]));
      default -> throw new IllegalArgumentException("grounds off|on|building <x1> <z1> <x2> <z2>|pad <x1> <y1> <z1> <x2> <y2> <z2>|drop <block> <item>");
    }
    return "ok";
  }

  private static Material material(String id) {
    Material m = Material.matchMaterial(id);
    if (m == null) throw new IllegalArgumentException("no block or item called " + id);
    return m;
  }

  /** Is a column on a building's footprint? */
  static boolean inBuilding(List<int[]> boxes, int x, int z) {
    for (int[] b : boxes) if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3]) return true;
    return false;
  }

  /** Is a block one of a pad's slots? */
  static boolean onPad(List<int[]> pads, int x, int y, int z) {
    for (int[] p : pads) if (x >= p[0] && x <= p[3] && y >= p[1] && y <= p[4] && z >= p[2] && z <= p[5]) return true;
    return false;
  }

  /** Is a block of a pad's own ground, air or walls (src/world/minecraft/pad.ts, boxes), the slots included? */
  static boolean aroundPad(List<int[]> pads, int x, int y, int z) {
    for (int[] p : pads) if (x >= p[0] - 3 && x <= p[3] + 3 && y >= p[1] - 4 && y <= p[4] + 8 && z >= p[2] - 4 && z <= p[5] + 4) return true;
    return false;
  }

  /** Cancelled, and why on the player's action bar, when it is beside a pad's slots. */
  private boolean besideSlots(Block b, org.bukkit.event.Cancellable e, org.bukkit.entity.Player p) {
    if (onPad(b) || !aroundPad(pads, b.getX(), b.getY(), b.getZ())) return false;
    e.setCancelled(true);
    tell.accept(p, Component.text("Lay the blocks on the pad's slots", NamedTextColor.RED));
    return true;
  }

  private boolean onPad(Block b) { return onPad(pads, b.getX(), b.getY(), b.getZ()); }

  private boolean protectedBlock(Block b) { return inBuilding(buildings, b.getX(), b.getZ()); }

  /** A grounds block outside the buildings breaks at the first hit, tool or none. */
  @EventHandler(ignoreCancelled = true)
  public void onDamage(BlockDamageEvent e) {
    if (on && drops.containsKey(e.getBlock().getType()) && !protectedBlock(e.getBlock())) e.setInstaBreak(true);
  }

  @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
  public void onBreak(BlockBreakEvent e) {
    if (besideSlots(e.getBlock(), e, e.getPlayer()) || !on || onPad(e.getBlock())) return;
    Block b = e.getBlock();
    if (protectedBlock(b)) {
      e.setCancelled(true);
      tell.accept(e.getPlayer(), Component.text("Nothing in a building breaks: gather in the grounds outside", NamedTextColor.RED));
      return;
    }
    Material item = drops.get(b.getType());
    if (item == null) return;
    e.setDropItems(false);
    // Into the hand at once, not dropped: a drop popped out of a trunk beside its leaves was often left lying where
    // a walking agent could not get near it ("you collected 0 oak_log", the smoke check, 2026-12-21). A full
    // inventory drops the rest at the player's feet.
    for (ItemStack left : e.getPlayer().getInventory().addItem(new ItemStack(item)).values())
      b.getWorld().dropItem(e.getPlayer().getLocation(), left);
  }

  @EventHandler(ignoreCancelled = true)
  public void onPlace(BlockPlaceEvent e) {
    if (besideSlots(e.getBlock(), e, e.getPlayer()) || !on || onPad(e.getBlock())) return;
    e.setCancelled(true);
    tell.accept(e.getPlayer(), Component.text("No placing blocks here: gather, craft and give instead", NamedTextColor.RED));
  }
}
