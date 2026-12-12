package lab;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.BAD_REQUEST;

@RestController
@RequestMapping("/api/rooms/{room}/versions")
public class History {
    final JdbcTemplate db;
    public History(JdbcTemplate db){this.db=db;}
    public record Revision(String author,String text) {}

    @GetMapping
    public List<Map<String,Object>> list(@PathVariable String room){
        return db.queryForList("select id,author,created from snapshots where room=? order by id desc",room);
    }
    @GetMapping("/{id}")
    public Map<String,Object> get(@PathVariable String room,@PathVariable long id){
        return db.queryForMap("select * from snapshots where room=? and id=?",room,id);
    }
    @PostMapping
    public Map<String,Object> save(@PathVariable String room,@RequestBody Revision rev){
        if(!room.matches("[a-zA-Z0-9_.-]{1,64}")||rev.author()==null||rev.author().length()>40||
                rev.text()==null||rev.text().length()>500000)
            throw new ResponseStatusException(BAD_REQUEST);
        return db.queryForMap("insert into snapshots(room,author,text) values(?,?,?) returning id",room,rev.author(),rev.text());
    }
}
