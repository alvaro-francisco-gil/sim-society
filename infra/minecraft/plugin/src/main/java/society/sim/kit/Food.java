package society.sim.kit;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.bukkit.Bukkit;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerQuitEvent;

/**
 * Food bars the engine holds (src/sim/hunger.ts): `/simkit food <name> <level>` puts a player's bar, an agent's or a
 * person's, at that level and keeps it there every tick, since peaceful refills it and walking drains it; `-` lets it
 * go. A player who leaves is let go too, so a later run without hunger finds the bar as Minecraft keeps it.
 */
final class Food implements Listener {
  private final Map<String, Integer> held = new ConcurrentHashMap<>();

  void hold(String name, String level) {
    if (level.equals("-")) { held.remove(name); return; }
    int n = Integer.parseInt(level);
    if (n < 0 || n > 20) throw new IllegalArgumentException("a food level is 0 to 20, not " + n);
    held.put(name, n);
    tick();
  }

  void tick() {
    held.forEach((name, n) -> {
      Player p = Bukkit.getPlayerExact(name);
      if (p == null) return;
      if (p.getFoodLevel() != n) p.setFoodLevel(n);
      if (p.getSaturation() != 0) p.setSaturation(0);
    });
  }

  void clear() { held.clear(); }

  @EventHandler
  public void onQuit(PlayerQuitEvent e) { held.remove(e.getPlayer().getName()); }
}
