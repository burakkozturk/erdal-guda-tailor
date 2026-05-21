package com.erdalguda.tailor.config;

import com.erdalguda.tailor.entity.Employee;
import com.erdalguda.tailor.entity.ProductionStage;
import com.erdalguda.tailor.entity.User;
import com.erdalguda.tailor.entity.UserRole;
import com.erdalguda.tailor.repository.EmployeeRepository;
import com.erdalguda.tailor.repository.ProductionStageRepository;
import com.erdalguda.tailor.repository.UserRepository;
import com.erdalguda.tailor.service.FabricService;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.boot.CommandLineRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
public class DataInitializer implements CommandLineRunner {

    private static final String DEFAULT_SEEDED_PASSWORD = "erdalguda123";
    private static final String LOCAL_EMAIL_DOMAIN = "@erdalguda.local";

    private final EmployeeRepository employeeRepository;
    private final ProductionStageRepository productionStageRepository;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JdbcTemplate jdbcTemplate;
    private final FabricService fabricService;

    public DataInitializer(
        EmployeeRepository employeeRepository,
        ProductionStageRepository productionStageRepository,
        UserRepository userRepository,
        PasswordEncoder passwordEncoder,
        JdbcTemplate jdbcTemplate,
        FabricService fabricService
    ) {
        this.employeeRepository = employeeRepository;
        this.productionStageRepository = productionStageRepository;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jdbcTemplate = jdbcTemplate;
        this.fabricService = fabricService;
    }

    @Override
    @Transactional
    public void run(String... args) {
        applyCompatibilityFixes();
        Map<String, Employee> employees = seedEmployeesIfNeeded();
        seedProductionStagesIfNeeded(employees);
        seedUsersIfNeeded(employees);
        // fabricService.seedDefaultFabric(); // Geçici olarak devre dışı — fabric sistemi sıfırlanıyor, "2191" otomatik geri gelmesin.
    }

    private void applyCompatibilityFixes() {
        jdbcTemplate.execute("alter table if exists orders drop constraint if exists orders_status_check");
        jdbcTemplate.execute("alter table if exists orders add column if not exists currency varchar(10)");
        jdbcTemplate.execute("alter table if exists orders add column if not exists payment_status varchar(20)");
        jdbcTemplate.execute("update orders set currency = 'TRY' where currency is null");
        jdbcTemplate.execute("update orders set payment_status = 'UNPAID' where payment_status is null");
    }

    private Map<String, Employee> seedEmployeesIfNeeded() {
        Map<String, String> seedEmployees = new LinkedHashMap<>();
        seedEmployees.put("Ufuk Baş", "Satış ve Ölçü Sorumlusu");
        seedEmployees.put("Şükran Özcan", "Kesimhane Sorumlusu");
        seedEmployees.put("Gamze Dalyan", "Kargo Hazırlık Sorumlusu");
        seedEmployees.put("Musa Katok", "Kargo Sorumlusu");
        seedEmployees.put("Seyfi Erol", "Ütü Sorumlusu");
        seedEmployees.put("Kemal Erbaş", "1. Kademe Makinacı");
        seedEmployees.put("Abdülkadir Suriyeli", "2. Kademe Makinacı");
        seedEmployees.put("Mehmet Şirin", "Pantolon Makinacı");
        seedEmployees.put("Hasan Sevinç", "Kontrol ve Revize Sorumlusu");
        seedEmployees.put("Erdal Güda", "Genel Kontrol");

        seedEmployees.forEach((fullName, roleTitle) ->
            employeeRepository.findByFullName(fullName).orElseGet(() -> {
                Employee employee = new Employee();
                employee.setFullName(fullName);
                employee.setRoleTitle(roleTitle);
                employee.setActive(true);
                return employeeRepository.save(employee);
            })
        );

        Map<String, Employee> employees = new LinkedHashMap<>();
        seedEmployees.keySet().forEach(fullName -> employees.put(
            fullName,
            employeeRepository.findByFullName(fullName)
                .orElseThrow(() -> new IllegalStateException("Seed employee not found: " + fullName))
        ));
        return employees;
    }

    private void seedProductionStagesIfNeeded(Map<String, Employee> employees) {
        createStageIfMissing(1, "Ölçü / Satış", "Müşteri ihtiyacı alınır, ürün ve ölçü süreci başlatılır.", employees.get("Ufuk Baş"));
        createStageIfMissing(2, "Kesimhane", "Kalıp ve kesim hazırlığı yapılır.", employees.get("Şükran Özcan"));
        createStageIfMissing(3, "Kargo Hazırlık", "Kesilen işler sevkiyata hazırlanır.", employees.get("Gamze Dalyan"));
        createStageIfMissing(4, "Ankara’dan İzmir’e Sevkiyat", "Ürün parçaları İzmir üretim hattına gönderilir.", employees.get("Gamze Dalyan"));
        createStageIfMissing(5, "İzmir Kargo Teslim Alma", "Sevkiyat İzmir tarafında teslim alınır.", employees.get("Musa Katok"));
        createStageIfMissing(6, "İzmir Fabrika Hazırlık / Ara Ütü", "Üretim öncesi hazırlık ve ara ütü işlemleri yapılır.", employees.get("Seyfi Erol"));
        createStageIfMissing(7, "1. Kademe Makina", "İlk makine üretim aşaması tamamlanır.", employees.get("Kemal Erbaş"));
        createStageIfMissing(8, "2. Kademe Makina", "İkinci makine üretim aşaması tamamlanır.", employees.get("Abdülkadir Suriyeli"));
        createStageIfMissing(9, "3. Kademe Makina / Pantolon", "Pantolon ve üçüncü kademe makine işleri yürütülür.", employees.get("Mehmet Şirin"));
        createStageIfMissing(10, "Son Ütü", "Ürün son ütü ve form kontrolünden geçer.", employees.get("Seyfi Erol"));
        createStageIfMissing(11, "İzmir’den Ankara’ya Kargo", "Tamamlanan ürün Ankara’ya sevk edilir.", employees.get("Musa Katok"));
        createStageIfMissing(12, "Ankara Kargo Teslim Alma", "Ankara teslim alma işlemi yapılır.", employees.get("Ufuk Baş"));
        createStageIfMissing(13, "Kontrol / Revize", "Son kontrol ve gerekiyorsa revize süreci yürütülür.", employees.get("Hasan Sevinç"));
        createStageIfMissing(14, "Müşteriye Teslim", "Ürün müşteri teslimine hazırlanır ve teslim edilir.", employees.get("Ufuk Baş"));
        createStageIfMissing(15, "Genel Kontrol / Sonuçlandırma", "Genel kontrol yapılır ve üretim işi sonuçlandırılır.", employees.get("Erdal Güda"));
    }

    private void createStageIfMissing(Integer stageOrder, String name, String description, Employee employee) {
        if (productionStageRepository.findByStageOrder(stageOrder).isPresent()) {
            return;
        }

        ProductionStage stage = new ProductionStage();
        stage.setStageOrder(stageOrder);
        stage.setName(name);
        stage.setDescription(description);
        stage.setDefaultResponsibleEmployee(employee);
        stage.setActive(true);
        productionStageRepository.save(stage);
    }

    private void seedUsersIfNeeded(Map<String, Employee> employees) {
        createUserIfMissing("erdal.guda", "Erdal Güda", UserRole.ADMIN, employees.get("Erdal Güda"));
        createUserIfMissing("ufuk.bas", "Ufuk Baş", UserRole.SALES, employees.get("Ufuk Baş"));
        createUserIfMissing("sukran.ozcan", "Şükran Özcan", UserRole.CUTTING, employees.get("Şükran Özcan"));
        createUserIfMissing("gamze.dalyan", "Gamze Dalyan", UserRole.PACKAGING, employees.get("Gamze Dalyan"));
        createUserIfMissing("musa.katok", "Musa Katok", UserRole.CARGO, employees.get("Musa Katok"));
        createUserIfMissing("seyfi.erol", "Seyfi Erol", UserRole.IRONING, employees.get("Seyfi Erol"));
        createUserIfMissing("kemal.erbas", "Kemal Erbaş", UserRole.MACHINIST, employees.get("Kemal Erbaş"));
        createUserIfMissing("abdulkadir.suriyeli", "Abdülkadir Suriyeli", UserRole.MACHINIST, employees.get("Abdülkadir Suriyeli"));
        createUserIfMissing("mehmet.sirin", "Mehmet Şirin", UserRole.MACHINIST, employees.get("Mehmet Şirin"));
        createUserIfMissing("hasan.sevinc", "Hasan Sevinç", UserRole.QUALITY_CONTROL, employees.get("Hasan Sevinç"));
    }

    private void createUserIfMissing(
        String username,
        String fullName,
        UserRole role,
        Employee employee
    ) {
        if (userRepository.existsByUsername(username)) {
            return;
        }

        User user = new User();
        user.setUsername(username);
        user.setPasswordHash(passwordEncoder.encode(DEFAULT_SEEDED_PASSWORD));
        user.setFullName(fullName);
        user.setEmail(username + LOCAL_EMAIL_DOMAIN);
        user.setRole(role);
        user.setEmployee(employee);
        user.setActive(true);
        userRepository.save(user);
    }
}
