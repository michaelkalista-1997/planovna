# MCP pro Plánovnu

Adresa produkčního MCP serveru je https://planovna.vercel.app/api/mcp. Používá Streamable HTTP a OAuth s autorizačním kódem a PKCE S256. Přihlášení probíhá přes stávající Firebase e-mail a heslo v prohlížeči. Učitel potřebuje ověřenou adresu přesně v doméně ssps.cz a aktivní profil.

## Připojení AI

V AI klientovi přidejte vzdálený MCP server s uvedenou adresou a podporou OAuth. Klient načte veřejná metadata, zaregistruje přesnou návratovou adresu a otevře přihlášení do Plánovny. Na stránce Připojení AI zkontrolujte jméno klienta, adresu pro návrat a požadovaná oprávnění a potvrďte přístup. Heslo se zadává pouze do přihlašovací stránky Plánovny.

Oprávnění plans:read umožňuje čtení dostupných plánů, plans:draft ukládání návrhů. Zpřístupněné nástroje jsou list_my_plans, read_plan, list_drafts, read_draft, read_reference, read_haxagon_courses a save_draft. AI klient musí podporovat OAuth discovery, dynamickou registraci klienta, parametr resource a PKCE S256. Konkrétní klient se konfigurací může lišit.

Nástroj read_haxagon_courses vrací názvy 28 evidovaných kurzů HAXAGONu, stručné tematické oblasti podle jejich osnov, odkaz na každý kurz a existující doporučené vazby na témata původních IT plánů. Lze vyhledat výrazem `query` nebo načíst jediný kurz přes `courseId`. Přehled je kontrolovaný snímek ze 14. 12. 2026; nejde o živý přístup k účtu učitele v HAXAGONu ani o úplná zadání úloh. Při dokončování plánu ověřte aktuální obsah a dostupnost kurzu přímo v HAXAGONu. Nástroj pouze čte podklady a nepřidává agentovi žádná práva k úpravě plánů.

Přístupový token platí nejvýše jednu hodinu. Tato verze nevydává obnovovací tokeny, po vypršení je potřeba znovu autorizovat připojení. V Plánovně otevřete Připojení AI a tlačítkem Odvolat přístup můžete již udělené oprávnění okamžitě odvolat. Každý požadavek navíc kontroluje aktuální stav Firebase účtu a aktivaci profilu. Odebrané přiřazení předmětu se uplatní při další operaci s návrhem.

## Návrhy a schválení

Učitel může přes MCP číst a navrhovat změny jen u vlastních předmětů. Správce má přístup ke všem plánům. Nový předmět může vzniknout jako návrh v IT, KB i GYM. ID přidělí server, nové přiřazení vznikne až po schválení a obsahuje autora návrhu.

Požádejte AI například o návrh druhého pololetí vašeho předmětu při zachování hodin nebo o založení nového tematického plánu. AI načte povolený plán, jeho revizi a podle potřeby ŠVP, katalog kompetencí a tematické oblasti kurzů HAXAGONu. Uložený návrh vrátí odkaz do přehledu Návrhy AI.

Původní očíslované IT karty (například IT v praxi I a II) lze přes návrh přepracovat i na jiný počet témat. AI musí nejprve načíst aktuální kartu nástrojem `read_plan`, ponechat její `id`, `custom: false` a aktuální `baseRevision` a u každého navrženého tématu uvést `term: 0` pro první nebo `term: 1` pro druhé pololetí. Schválení pak aktualizuje stejnou kartu. Není třeba zakládat duplicitní předmět ani mazat vzorovou kartu. Již vytvořené duplicitní návrhy může garant v přehledu Návrhy zahodit.

Učitel nebo správce v Plánovně uvidí změny údajů, témat, činností, hodin, kompetencí a kurzů. Návrh může před schválením upravit. Tlačítko Schválit a zveřejnit provede transakční zápis do platných plánů. MCP nemá schvalovací nástroj ani přístup k přímému ukládání plánů. Schválení vyžaduje Firebase relaci webu a kontrolu původu požadavku. Připojovací MCP token k tomu nestačí.

Při změně výchozího plánu server schválení odmítne a vyžádá nový návrh podle aktuální revize. Stejně odmítne schválení po odebrání přístupu učitele. Při schválení se uchová předchozí verze a autor i schvalující v kolekci plan_history. Návrh lze také zahodit.

## Provoz

Používají se stávající proměnné PLANOVNA_ORIGIN, FIREBASE_SERVICE_ACCOUNT a FIRESTORE_PLANS_ENABLED. Další přihlašovací služba ani ruční registrace OAuth aplikace nejsou potřeba. Přímý klientský přístup do Firestore dál zakazují firestore.rules.

Nové kolekce vzniknou při prvním použití. Jsou to plan_drafts, plan_history, oauthClients, oauthPending, oauthCodes, oauthTokens, oauthGrants a oauthRateLimits. Kódy a tokeny jsou v databázi vedené pod hashi. Expirace je vynucená serverem. U dočasných OAuth kolekcí lze nastavit Firestore TTL na cleanupAt pro průběžný úklid. Platnost oprávnění na TTL nezávisí. Role správce zůstává v teachers pod role admin a active true.

Zveřejněné plány a web lze číst bez přihlášení. GET /api/plans má veřejný režim bez metadat vlastníků. Úpravy plánů, /api/drafts a /api/teachers dál chrání Firebase brána a vlastní serverové kontroly. /api/oauth má vlastní autorizaci a /api/mcp ověření přístupového tokenu. Veřejné čtení nemění rozsah oprávnění MCP k návrhům.
