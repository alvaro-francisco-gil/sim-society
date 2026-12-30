package society.sim.kit;

import java.util.ArrayList;
import java.util.List;
import org.bukkit.Bukkit;
import org.bukkit.NamespacedKey;
import org.bukkit.World;
import org.bukkit.entity.Animals;
import org.bukkit.entity.Chicken;
import org.bukkit.entity.Cow;
import org.bukkit.entity.Pig;
import org.bukkit.entity.Sheep;
import org.bukkit.persistence.PersistentDataType;

/**
 * Herds of the open world have young by themselves. Minecraft's animals breed only when fed by hand, and in a world without
 * monsters none is born wild either, so what villages hunted never came back (docs/wild.md, "Nature"). `/simkit herds <ticks>`:
 * two grown cows, sheep, pigs or chickens near each other have one young every so many ticks, until the land about them is
 * full; `-` leaves them to Minecraft. A kind hunted down to one is gone from there.
 */
final class Herds {
  /** How near each other two must be, how far a herd's land reaches, and how many of a kind it feeds. */
  static final int NEAR = 16, LAND = 32, FULL = 10;

  record Beast(String kind, double x, double y, double z, boolean grown, boolean due) {
    boolean within(Beast o, int blocks) {
      double dx = x - o.x, dy = y - o.y, dz = z - o.z;
      return kind.equals(o.kind) && dx * dx + dy * dy + dz * dz <= (double) blocks * blocks;
    }
  }

  private final NamespacedKey bore;
  private volatile long every;

  Herds(SimKit kit) { bore = new NamespacedKey(kit, "bore"); }

  void every(long ticks) {
    if (ticks < 0) throw new IllegalArgumentException("herds take ticks of 0 or more, not " + ticks);
    every = ticks;
  }

  /** The pairs that have young now, by their places in the list. */
  static List<int[]> pairs(List<Beast> all) {
    List<int[]> out = new ArrayList<>();
    boolean[] taken = new boolean[all.size()];
    for (int i = 0; i < all.size(); i++) {
      Beast a = all.get(i);
      if (taken[i] || !a.grown || !a.due) continue;
      long there = all.stream().filter(o -> a.within(o, LAND)).count() + out.stream().filter(p -> a.within(all.get(p[0]), LAND)).count();
      if (there >= FULL) continue;
      for (int j = i + 1; j < all.size(); j++) {
        Beast b = all.get(j);
        if (taken[j] || !b.grown || !b.due || !a.within(b, NEAR)) continue;
        taken[i] = taken[j] = true;
        out.add(new int[] {i, j});
        break;
      }
    }
    return out;
  }

  void tick() {
    if (every == 0) return;
    for (World w : Bukkit.getWorlds()) {
      long now = w.getGameTime();
      List<Animals> beasts = new ArrayList<>();
      for (Animals a : w.getEntitiesByClass(Animals.class)) if (a instanceof Cow || a instanceof Sheep || a instanceof Pig || a instanceof Chicken) beasts.add(a);
      List<Beast> seen = new ArrayList<>();
      for (Animals a : beasts) {
        var kept = a.getPersistentDataContainer();
        // One not met before is somewhere in its year, or a whole land would bear on the same tick.
        if (!kept.has(bore, PersistentDataType.LONG)) kept.set(bore, PersistentDataType.LONG, now - (long) (Math.random() * every));
        var at = a.getLocation();
        seen.add(new Beast(a.getType().name(), at.getX(), at.getY(), at.getZ(), a.isAdult(), now - kept.get(bore, PersistentDataType.LONG) >= every));
      }
      for (int[] pair : pairs(seen)) {
        Animals mother = beasts.get(pair[0]);
        w.spawn(mother.getLocation(), mother.getType().getEntityClass().asSubclass(Animals.class), young -> {
          young.setBaby();
          young.getPersistentDataContainer().set(bore, PersistentDataType.LONG, now);
          if (young instanceof Sheep lamb && mother instanceof Sheep ewe) lamb.setColor(ewe.getColor());
        });
        for (int i : pair) beasts.get(i).getPersistentDataContainer().set(bore, PersistentDataType.LONG, now);
      }
    }
  }
}
