package society.sim.kit;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.bukkit.Bukkit;
import org.bukkit.GameRule;
import org.bukkit.Material;
import org.bukkit.World;
import org.bukkit.entity.Cow;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.entity.EntityDamageEvent;
import org.bukkit.event.entity.FoodLevelChangeEvent;
import org.bukkit.event.player.PlayerInteractEntityEvent;
import org.bukkit.event.player.PlayerItemConsumeEvent;
import org.bukkit.event.player.PlayerQuitEvent;
import org.bukkit.persistence.PersistentDataType;

/**
 * Food bars in a run with hunger (src/sim/hunger.ts), eaten as Minecraft eats. `/simkit food <name> <level>` puts a
 * player's bar, an agent's or a person's, at that level and keeps it there: only eating raises it (the research server
 * is peaceful, which refills it) and only the engine's drain lowers it (walking would). `/simkit food <name> drain <n>`
 * lowers it and answers `food=<level>`; `-` lets it go. Eating goes through, and what a person ate is queued for the
 * engine as `<name> ate <item> <level>` (`/simkit poll`). A player who leaves is let go too, so a later run without
 * hunger finds the bar as Minecraft keeps it.
 *
 * `/simkit starving <seconds>` sets how long an empty stomach takes to cost a point of health in the open world, where
 * bars are Minecraft's own (src/sim/wild.ts); `-` gives back Minecraft's four seconds. `/simkit mending <seconds>` sets
 * how long one who has eaten, though not their fill, takes to mend a point; `-` leaves mending to Minecraft, whose
 * players mend with 18 food or more and otherwise never. With either set, a cow gives milk once a day, and milk feeds.
 */
final class Food implements Listener {
  private final SimKit kit;
  /** Where each held bar stays until its holder eats or the engine drains it. */
  private final Map<String, Integer> held = new ConcurrentHashMap<>();
  /** Who has just eaten, and what: their bar is read as it is at the next tick. */
  private final Map<String, String> ate = new ConcurrentHashMap<>();

  /** Milliseconds between two hurts of starving; 0 leaves them to Minecraft. */
  private volatile long starvingMillis;
  /** When each one starving was last hurt by it, or began to starve. */
  private final Map<String, Long> starved = new ConcurrentHashMap<>();

  /** Milliseconds between two points mended below Minecraft's own 18 food; 0, none. */
  private volatile long mendingMillis;
  /** When each one hurt last mended a point, or began to. */
  private final Map<String, Long> mended = new ConcurrentHashMap<>();
  /** The least food one mends with: below it people are told they are very hungry and weak (src/world/wild.ts). */
  static final int MENDS_FROM = 7;
  /** From here on Minecraft mends by itself. */
  static final int FULL = 18;

  Food(SimKit kit) { this.kit = kit; milked = new org.bukkit.NamespacedKey(kit, "milked"); }

  void mending(int seconds) {
    if (seconds < 0) throw new IllegalArgumentException("mending takes seconds of 0 or more, not " + seconds);
    mendingMillis = seconds * 1000L;
    mended.clear();
  }

  static boolean mends(int food) { return food >= MENDS_FROM && food < FULL; }

  private void mend(long now) {
    for (Player p : Bukkit.getOnlinePlayers()) {
      double max = p.getAttribute(org.bukkit.attribute.Attribute.GENERIC_MAX_HEALTH).getValue();
      if (p.isDead() || p.getHealth() >= max || !mends(p.getFoodLevel())) { mended.remove(p.getName()); continue; }
      if (!due(mended.putIfAbsent(p.getName(), now), now, mendingMillis)) continue;
      heal(p);
      mended.put(p.getName(), now);
    }
  }

  /** What drinking a bucket of milk is worth in the open world, where Minecraft gives nothing for it. */
  static final int MILK = 6;
  /** Ticks from one milking of a cow to the next: a day, or one cow would feed a village for ever. */
  static final long MILK_AGAIN = 24_000;
  private final org.bukkit.NamespacedKey milked;

  private boolean openWorld() { return starvingMillis > 0 || mendingMillis > 0; }

  static boolean givesMilk(Long last, long now) { return last == null || now - last >= MILK_AGAIN; }

  @EventHandler(ignoreCancelled = true)
  public void onMilk(PlayerInteractEntityEvent e) {
    if (!openWorld() || !(e.getRightClicked() instanceof Cow cow) || !cow.isAdult()) return;
    if (e.getPlayer().getInventory().getItem(e.getHand()).getType() != Material.BUCKET) return;
    long now = cow.getWorld().getGameTime();
    var kept = cow.getPersistentDataContainer();
    if (givesMilk(kept.get(milked, PersistentDataType.LONG), now)) kept.set(milked, PersistentDataType.LONG, now);
    else e.setCancelled(true);
  }

  @EventHandler(ignoreCancelled = true)
  public void onDrink(PlayerItemConsumeEvent e) {
    Player p = e.getPlayer();
    if (openWorld() && e.getItem().getType() == Material.MILK_BUCKET && !held.containsKey(p.getName())) p.setFoodLevel(Math.min(20, p.getFoodLevel() + MILK));
  }

  void starving(int seconds) {
    if (seconds < 0) throw new IllegalArgumentException("starving takes seconds of 0 or more, not " + seconds);
    starvingMillis = seconds * 1000L;
    starved.clear();
  }

  @EventHandler(ignoreCancelled = true)
  public void onStarve(EntityDamageEvent e) {
    if (starvingMillis == 0 || e.getCause() != EntityDamageEvent.DamageCause.STARVATION || !(e.getEntity() instanceof Player p)) return;
    long now = System.currentTimeMillis();
    if (due(starved.putIfAbsent(p.getName(), now), now, starvingMillis)) starved.put(p.getName(), now);
    else e.setCancelled(true);
  }

  /** Whether what comes every so often comes now to one it last came to at `last`; null, one for whom it has only begun. */
  static boolean due(Long last, long now, long every) { return last != null && now - last >= every; }

  /** The `food` subcommand; its answer for the engine. */
  String command(String name, String[] args) {
    if (args[0].equals("-")) { held.remove(name); ate.remove(name); return "ok"; }
    if (args[0].equals("drain")) {
      int n = Integer.parseInt(args[1]);
      Integer was = held.get(name);
      if (was == null) {
        Player p = Bukkit.getPlayerExact(name);
        if (p == null) throw new IllegalArgumentException(name + " is not online and holds no bar");
        was = p.getFoodLevel();
      }
      int now = drained(was, n);
      held.put(name, now);
      tick();
      return "food=" + now;
    }
    int n = Integer.parseInt(args[0]);
    if (n < 0 || n > 20) throw new IllegalArgumentException("a food level is 0 to 20, not " + n);
    held.put(name, n);
    tick();
    return "ok";
  }

  static int drained(int level, int n) { return Math.max(0, level - n); }

  /** Peaceful's refill and walking's drain are cancelled for a held bar; eating (an item) goes through. */
  @EventHandler(ignoreCancelled = true)
  public void onFood(FoodLevelChangeEvent e) {
    if (!(e.getEntity() instanceof Player p)) return;
    if (e.getFoodLevel() > 0) starved.remove(p.getName());
    if (!held.containsKey(p.getName())) return;
    if (e.getItem() == null) { e.setCancelled(true); return; }
    ate.put(p.getName(), e.getItem().getType().getKey().getKey());
  }

  /** Every tick: a bar that moved without eating is put back; one that moved by eating is kept, and reported. */
  void tick() {
    regeneration(held.isEmpty());
    boolean heal = ++ticks % 20 == 0;
    if (heal && mendingMillis > 0) mend(System.currentTimeMillis());
    held.forEach((name, n) -> {
      Player p = Bukkit.getPlayerExact(name);
      if (p == null) return;
      String item = ate.remove(name);
      if (item != null) {
        int now = p.getFoodLevel();
        held.put(name, now);
        if (kit.isPerson(p)) kit.outbox.add(name + " ate " + item + " " + now);
        return;
      }
      if (p.getFoodLevel() != n) p.setFoodLevel(n);
      steady(p, n);
      if (heal) heal(p);
    });
  }

  private long ticks;

  /**
   * Peaceful refills a bar by one every half second without a FoodLevelChangeEvent, so a held bar went up for one tick
   * and back down: the drumsticks flickered. While any bar is held, the world's natural regeneration is off (it gates
   * both of peaceful's refills) and {@link #heal} gives back peaceful's one heart-half a second; with none held it is on.
   */
  private static void regeneration(boolean on) {
    for (World w : Bukkit.getWorlds())
      if (!Boolean.valueOf(on).equals(w.getGameRuleValue(GameRule.NATURAL_REGENERATION))) w.setGameRule(GameRule.NATURAL_REGENERATION, on);
  }

  private static void heal(Player p) {
    double max = p.getAttribute(org.bukkit.attribute.Attribute.GENERIC_MAX_HEALTH).getValue();
    if (!p.isDead() && p.getHealth() < max) p.setHealth(Math.min(max, p.getHealth() + 1));
  }

  /**
   * Walking and jumping still wear saturation down to 0 under a held bar, and the client shakes the drumsticks
   * whenever saturation is 0: so exhaustion is cleared and saturation kept at {@link #saturation}, which leaves the
   * shaking to a truly empty bar, as a cue.
   */
  private static void steady(Player p, int level) {
    p.setExhaustion(0);
    float s = saturation(level);
    if (p.getSaturation() != s) p.setSaturation(s);
  }

  /** The saturation a held bar keeps: 5, never more than the bar itself (as in Minecraft), so 0 on an empty bar. */
  static float saturation(int level) { return Math.min(5f, level); }

  void clear() { held.clear(); ate.clear(); starving(0); mending(0); regeneration(true); }

  @EventHandler
  public void onQuit(PlayerQuitEvent e) { held.remove(e.getPlayer().getName()); ate.remove(e.getPlayer().getName()); starved.remove(e.getPlayer().getName()); }
}
