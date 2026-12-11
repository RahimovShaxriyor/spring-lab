const lessons = [
['atomicity','ACID и транзакции','Перевод сохраняется целиком','Базовый',
'Atomicity означает, что списание и зачисление выполняются как одна операция. Spring откатывает транзакцию при необработанном RuntimeException.',
'В учебном банковском API реализуйте перевод 100.00 со счёта Alice (1000.00) на Bob (500.00). При ошибке после списания оба исходных баланса должны сохраниться. Используйте BigDecimal и отклоняйте нулевую или отрицательную сумму.',
'Поместите обе операции в публичный метод Spring-сервиса с @Transactional. Для сценария отказа используйте отсутствующий счёт получателя.',
`@Transactional
public void transfer(long fromId, long toId, BigDecimal amount) {
    if (amount.signum() <= 0 || fromId == toId) {
        throw new IllegalArgumentException("Некорректный перевод");
    }
    Account from = accounts.findById(fromId).orElseThrow();
    if (from.getBalance().compareTo(amount) < 0) {
        throw new IllegalStateException("Недостаточно средств");
    }
    from.setBalance(from.getBalance().subtract(amount));
    accounts.flush();
    Account to = accounts.findById(toId).orElseThrow();
    to.setBalance(to.getBalance().add(amount));
}`,
`// @SpringBootTest, без @Transactional на тесте.
// Перед каждым тестом создайте Alice и Bob с исходными балансами.
@Test
void missingRecipientRollsBackDebit() {
    assertThatThrownBy(() -> service.transfer(alice, -1L, new BigDecimal("100.00")))
        .isInstanceOf(NoSuchElementException.class);
    assertThat(balance(alice)).isEqualByComparingTo("1000.00");
    assertThat(balance(bob)).isEqualByComparingTo("500.00");
}
@Test
void transferUpdatesBothBalances() {
    service.transfer(alice, bob, new BigDecimal("100.00"));
    assertThat(balance(alice)).isEqualByComparingTo("900.00");
    assertThat(balance(bob)).isEqualByComparingTo("600.00");
}`,
'После успешного перевода сумма балансов равна 1500.00. После отказа повторно прочитайте оба баланса из базы.','Проверьте, где проходит граница транзакции.'],
['rollback','ACID и транзакции','Откат при checked exception','Базовый',
'По умолчанию checked exception не приводит к откату. Правило можно задать на методе.',
'Сделайте метод debitThenFail, который списывает 100.00 и выбрасывает IOException. Проверьте откат.',
'Вызовите метод через внедрённый Spring-бин, чтобы сработал транзакционный прокси.',
`@Transactional(rollbackFor = IOException.class)
public void debitThenFail(long id) throws IOException {
    Account account = accounts.findById(id).orElseThrow();
    account.setBalance(account.getBalance().subtract(new BigDecimal("100.00")));
    throw new IOException("Ошибка обработки перевода");
}`,
`@Test
void checkedFailureRollsBack() {
    assertThatThrownBy(() -> service.debitThenFail(alice))
        .isInstanceOf(IOException.class);
    assertThat(balance(alice)).isEqualByComparingTo("1000.00");
}`,'Баланс после ошибки равен исходному. Выполняйте тест без общей транзакции.','Сравните чтение данных на разных уровнях изоляции.'],
['isolation','Изоляция транзакций','Два чтения одного баланса','Средний',
'В PostgreSQL READ COMMITTED создаёт снимок на каждый SQL-запрос. REPEATABLE READ сохраняет снимок на протяжении транзакции.',
'Прочитайте баланс дважды внутри одной транзакции. Между чтениями отдельная транзакция должна изменить баланс с 1000 на 900 и зафиксировать изменение.',
'Используйте JdbcTemplate, чтобы оба чтения дошли до PostgreSQL. Запустите внешний шаблон без общей тестовой транзакции.',
`TransactionTemplate outer = new TransactionTemplate(txManager);
outer.setIsolationLevel(isolation);
TransactionTemplate writer = new TransactionTemplate(txManager);
writer.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
return outer.execute(read -> {
    BigDecimal first = balance(id);
    writer.executeWithoutResult(write -> jdbc.update(
        "update account set balance = 900 where id = ?", id));
    return List.of(first.intValueExact(), balance(id).intValueExact());
});`,
`@Test
void selectsSeeDifferentSnapshots() {
    assertThat(readTwice(TransactionDefinition.ISOLATION_READ_COMMITTED))
        .containsExactly(1000, 900);
    resetBalanceTo1000();
    assertThat(readTwice(TransactionDefinition.ISOLATION_REPEATABLE_READ))
        .containsExactly(1000, 1000);
}`,'Два независимых подключения показывают разные результаты в зависимости от изоляции.','Добавьте защиту от перезаписи параллельного изменения.'],
['optimistic','Блокировки','Optimistic Locking через @Version','Средний',
'Версия строки позволяет обнаружить, что другой запрос уже изменил запись после вашего чтения.',
'Добавьте @Version в Account. В двух транзакциях измените один счёт, загрузив старую версию до первого коммита.',
'Удержите первую транзакцию открытой, выполните обновление через REQUIRES_NEW, затем вызовите flush первой.',
`// Поле сущности Account
@Version
private Long version;`,
`@Test
void staleChangeFails() {
    assertThatThrownBy(() -> outer.executeWithoutResult(status -> {
        Account stale = accounts.findById(alice).orElseThrow();
        inner.executeWithoutResult(tx -> accounts.findById(alice).orElseThrow()
            .setBalance(new BigDecimal("900.00")));
        stale.setBalance(new BigDecimal("850.00"));
        accounts.flush();
    })).isInstanceOf(OptimisticLockingFailureException.class);
    assertThat(balance(alice)).isEqualByComparingTo("900.00");
}`,'Один коммит проходит. Устаревшее изменение отклоняется, а баланс остаётся 900.00.','Сравните с блокировкой строки при чтении.'],
['pessimistic','Блокировки','Pessimistic Locking для списания','Средний',
'PESSIMISTIC_WRITE удерживает блокировку строки до конца транзакции. Второй запрос ждёт, пока первый завершится.',
'Добавьте findByIdForUpdate и примените его в сервисе списания. При балансе 100.00 два списания по 80.00 должны дать один успех и один отказ.',
'Загрузите баланс под блокировкой внутри @Transactional. Проверьте сумму и только затем измените баланс.',
`@Lock(LockModeType.PESSIMISTIC_WRITE)
@Query("select a from Account a where a.id = :id")
Optional<Account> findByIdForUpdate(@Param("id") long id);`,
`@Test
void concurrentWithdrawalsKeepBalancePositive() throws Exception {
    // Помощник запускает два вызова Spring-сервиса
    // через ExecutorService и общий CountDownLatch.
    assertThat(withdrawInParallel(alice, new BigDecimal("80.00")))
        .containsExactlyInAnyOrder(true, false);
    assertThat(balance(alice)).isEqualByComparingTo("20.00");
}`,'Каждый вызов использует собственную транзакцию. Ожидание Future ограничено таймаутом.','Сравните блокировку с условным UPDATE.'],
['concurrency','Конкурентный доступ','Атомарное списание одним UPDATE','Продвинутый',
'Условный UPDATE проверяет остаток и меняет его одним SQL-оператором. Количество обновлённых строк показывает результат.',
'Напишите debit(id, amount) через JdbcTemplate. Протестируйте две конкурентные попытки списать 80.00 при остатке 100.00.',
'Отклоняйте неположительные суммы до запроса. Добавьте balance >= amount в WHERE.',
`public boolean debit(long id, BigDecimal amount) {
    if (amount.signum() <= 0) throw new IllegalArgumentException();
    return jdbc.update("""
        update account set balance = balance - ?
        where id = ? and balance >= ?
        """, amount, id, amount) == 1;
}`,
`@Test
void onlyOneConcurrentDebitPasses() throws Exception {
    assertThat(runTwoDebits(alice, new BigDecimal("80.00")))
        .containsExactlyInAnyOrder(true, false);
    assertThat(balance(alice)).isEqualByComparingTo("20.00");
}`,'Сверьте результат каждого вызова и остаток в PostgreSQL.','Добавьте REST-обработку отказа.'],
['security','Spring Security','Доступ к переводам по ролям','Средний',
'Authentication определяет пользователя. Authorization проверяет, может ли этот пользователь выполнить операцию.',
'Разрешите POST /api/transfers только роли USER. Проверьте 401 для гостя, 403 для VIEWER и успешный вызов для USER.',
'Для учебного stateless API на Bearer JWT настройте resource server. В тестах используйте jwt() из spring-security-test.',
`@Bean
SecurityFilterChain api(HttpSecurity http) throws Exception {
    return http.csrf(csrf -> csrf.disable())
        .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .authorizeHttpRequests(a -> a
            .requestMatchers(HttpMethod.POST, "/api/transfers").hasRole("USER")
            .anyRequest().authenticated())
        .oauth2ResourceServer(o -> o.jwt(Customizer.withDefaults()))
        .build();
}`,
`@Test
void viewerCannotTransfer() throws Exception {
    mvc.perform(post("/api/transfers")
        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_VIEWER"))))
        .andExpect(status().isForbidden());
}`,'В приложении задан JwtDecoder. Для доступа к конкретному счёту дополнительно проверьте его владельца.','Согласуйте коды ответов и формат ошибок API.'],
['rest','REST API','Валидация запроса перевода','Базовый',
'Bean Validation проверяет входные данные до вызова бизнес-логики. Некорректный JSON или DTO возвращает HTTP 400.',
'Добавьте DTO с обязательными идентификаторами счетов и положительной суммой. Отправьте нулевую сумму через MockMvc.',
'Используйте spring-boot-starter-validation и @Valid на @RequestBody.',
`record TransferRequest(@NotNull Long fromId, @NotNull Long toId,
                       @NotNull @Positive BigDecimal amount) {}

@PostMapping("/api/transfers")
ResponseEntity<Void> transfer(@Valid @RequestBody TransferRequest request) {
    service.transfer(request.fromId(), request.toId(), request.amount());
    return ResponseEntity.noContent().build();
}`,
`@Test
void rejectsZeroAmount() throws Exception {
    mvc.perform(post("/api/transfers").contentType(MediaType.APPLICATION_JSON)
        .content("{\\"fromId\\":1,\\"toId\\":2,\\"amount\\":0}"))
        .andExpect(status().isBadRequest());
    verifyNoInteractions(service);
}`,'В MVC-тесте обеспечьте доступ к endpoint. Сервис не должен вызываться для невалидного запроса.','Добавьте ограничение баланса на уровне базы данных.'],
['postgres','PostgreSQL','Инвариант баланса на уровне базы','Средний',
'CHECK защищает данные, даже если какой-то клиент пишет напрямую в базу.',
'Добавьте миграцию с ограничением balance >= 0. Проверьте отказ при прямой попытке записать отрицательный баланс.',
'Balance объявите NOT NULL. Перед миграцией проверьте уже существующие строки.',
`-- Миграция Flyway
alter table account alter column balance set not null;
alter table account add constraint account_nonnegative_balance
    check (balance >= 0);`,
`@Test
void dbRejectsNegativeBalance() {
    assertThatThrownBy(() ->
        jdbc.update("update account set balance = -1 where id = ?", alice))
        .isInstanceOf(DataIntegrityViolationException.class);
}`,'Тест работает на PostgreSQL, а приложение возвращает понятную ошибку при нехватке средств.','Оптимизируйте загрузку связанных сущностей.'],
['jpa','Hibernate/JPA','Загрузка истории без N+1','Средний',
'N+1 появляется, когда после одной загрузки списка Hibernate делает отдельный запрос для связанной сущности каждой строки.',
'Загрузите список Transfer с двумя связями @ManyToOne и проверьте число SQL-запросов при чтении исходных счетов и получателей.',
'Для небольшого списка используйте @EntityGraph. Включите статистику Hibernate только в тесте.',
`@EntityGraph(attributePaths = {"source", "target"})
List<Transfer> findBySourceIdOrderByIdDesc(long sourceId);`,
`@Test
void usesOneQueryForHistory() {
    entityManager.clear();
    stats.clear();
    var transfers = repository.findBySourceIdOrderByIdDesc(alice);
    assertThat(transfers).isNotEmpty();
    transfers.forEach(t -> {
        t.getSource().getBalance();
        t.getTarget().getBalance();
    });
    assertThat(stats.getPrepareStatementCount()).isEqualTo(1);
}`,'Используйте фикстуру с несколькими получателями и очистите persistence context перед измерением.','Проверьте интеграцию на реальном PostgreSQL.'],
['testing','Тестирование','Spring Boot + Testcontainers','Средний',
'Testcontainers запускает PostgreSQL для интеграционных тестов. @ServiceConnection передаёт параметры подключения в Spring Boot.',
'Перенесите тест отката на PostgreSQL. Добавьте spring-boot-testcontainers и модули Testcontainers для JUnit и PostgreSQL.',
'Используйте статический контейнер на класс и отключите подмену DataSource, если тестируете через @DataJpaTest.',
`@SpringBootTest
@Testcontainers
class TransferIntegrationTest {
    @Container @ServiceConnection
    static PostgreSQLContainer<?> postgres =
        new PostgreSQLContainer<>("postgres:16");

    @Autowired JdbcTemplate jdbc;

    @Test
    void usesPostgres() {
        assertThat(jdbc.queryForObject("select version()", String.class))
            .contains("PostgreSQL");
    }
}`,
`@Test
void schemaContainsAccountTable() {
    assertThat(jdbc.queryForObject(
        "select count(*) from account", Long.class)).isNotNegative();
}`,'Выполните ./mvnw test при работающем Docker и убедитесь, что миграции применились.','Упакуйте приложение в Docker-образ.'],
['docker','Docker','Контейнер для Spring Boot','Средний',
'Собранный JAR запускается в одном и том же окружении на любом хосте с Docker.',
'Соберите Java 21 образ с непривилегированным пользователем. Передайте параметры базы через переменные окружения.',
'Сначала получите исполняемый JAR через Maven. Задайте постоянное имя файла в сборке.',
`FROM eclipse-temurin:21-jre
WORKDIR /app
COPY target/bank.jar app.jar
USER 10001:10001
ENTRYPOINT ["java", "-jar", "/app/app.jar"]`,
`@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class StartupTest {
    @Test
    void contextStarts() {}
}`,'Соберите образ, запустите контейнер с PostgreSQL и проверьте /actuator/health.','Автоматизируйте тестирование и сборку.'],
['ci','CI','Проверка проекта на каждый pull request','Средний',
'CI запускает одинаковые проверки для всех изменений. Maven verify включает предыдущие фазы и интеграционные тесты, если подключён Failsafe.',
'Добавьте GitHub Actions workflow на pull_request. Выполните verify на Java 21.',
'Закоммитьте Maven Wrapper и убедитесь, что тесты с Testcontainers видят Docker.',
`name: Java CI
on: [pull_request]
jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: '21'
          cache: maven
      - run: ./mvnw -B verify`,
`@Test
void sumOfBalancesIsPreserved() {
    service.transfer(alice, bob, new BigDecimal("100.00"));
    assertThat(balance(alice).add(balance(bob))).isEqualByComparingTo("1500.00");
}`,'Убедитесь, что GitHub Actions показывает результат verify, и прикрепите ссылку на PR.','Добавьте проверку здоровья и метрику перевода.'],
['production','Production-инструменты','Health check и счётчик переводов','Продвинутый',
'Actuator показывает состояние приложения, а Micrometer считает операции. Метрика успеха должна учитывать подтверждённые переводы.',
'Добавьте health endpoint и счётчик bank.transfers.committed. Проверьте, что отказ не увеличивает счётчик.',
'Опубликуйте событие из транзакционного сервиса. Обработайте его через AFTER_COMMIT в отдельном Spring-бине.',
`@Component
class TransferMetrics {
    private final Counter completed;
    TransferMetrics(MeterRegistry registry) {
        completed = registry.counter("bank.transfers.committed");
    }
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void count(TransferCompleted event) {
        completed.increment();
    }
}
record TransferCompleted() {}`,
`@Test
void onlyCommittedTransfersCount() {
    Counter counter = registry.counter("bank.transfers.committed");
    double before = counter.count();
    assertThatThrownBy(() -> service.transfer(alice, -1L, new BigDecimal("10.00")));
    assertThat(counter.count()).isEqualTo(before);
    service.transfer(alice, bob, new BigDecimal("10.00"));
    assertThat(counter.count()).isEqualTo(before + 1);
}`,'Проверьте /actuator/health и счётчик после успешного перевода и отката.','Соберите итоговый PR с инструкцией запуска и результатами CI.']
].map(([id,topic,title,level,explanation,assignment,hint,solution,tests,check,next]) => ({id,topic,title,level,explanation,assignment,hint,solution,tests,check,next}));
