package society.sim.kit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.bukkit.Material;
import org.junit.jupiter.api.Test;

class MenusTest {
  @Test
  void aMenuHasTheRowsItsButtonsNeed() {
    assertEquals(1, Menus.Menu.rows(0));
    assertEquals(1, Menus.Menu.rows(9));
    assertEquals(2, Menus.Menu.rows(10));
    assertEquals(6, Menus.Menu.rows(54));
    assertEquals(6, Menus.Menu.rows(80));
  }

  @Test
  void wrapsALoreLineAtSpaces() {
    assertEquals(List.of("Ana holds the sticks,", "Bruno the cobblestone"), Menus.wrap("Ana holds the sticks, Bruno the cobblestone", 21));
  }

  @Test
  void aBookshelfOrALecternIsTheShelfOfRecipes() {
    assertTrue(Menus.isShelf(Material.BOOKSHELF));
    assertTrue(Menus.isShelf(Material.LECTERN));
    assertFalse(Menus.isShelf(Material.CRAFTING_TABLE));
  }
}
