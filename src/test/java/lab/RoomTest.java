package lab;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class RoomTest {
    @Test void route(){assertEquals("agent.ts",Rooms.room("/ws/agent.ts"));}
    @Test void invalid(){assertThrows(IllegalArgumentException.class,()->Rooms.room("/ws/bad name"));}
}
