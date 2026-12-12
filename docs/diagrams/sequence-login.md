# Sequence diagram – Login (owner: Hagar)

```mermaid
sequenceDiagram
    autonumber
    actor U as User (doctor / nurse / guest with room number)
    participant L as Login page (React)
    participant A as auth.js / api.js
    participant C as AuthController
    participant R as UserRepository
    participant DB as PostgreSQL (users)
    participant T as TokenService

    U->>L: choose tab, enter username + password
    L->>A: login(username, password, role)
    A->>C: POST /api/auth/login {username, password, role}
    C->>R: findByUsername(username)
    R->>DB: SELECT * FROM users WHERE username = ?
    DB-->>R: user row (password_hash, role)
    R-->>C: User
    alt password matches (BCrypt), role = tab, account active (room: checked in, check-out date not passed)
        C->>T: createToken(user)
        T-->>C: signed JWT (8 h)
        C-->>A: 200 {token, user}
        A->>A: save token + user in sessionStorage
        A-->>L: {ok: true, user}
        L-->>U: doctor / nurse → Dashboard, patient → Patient portal
    else wrong password, wrong tab or room not checked in
        C-->>A: 401 {message}
        A-->>L: {ok: false, message}
        L-->>U: show the error
    end
```
