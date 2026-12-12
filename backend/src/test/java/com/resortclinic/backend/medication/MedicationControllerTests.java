package com.resortclinic.backend.medication;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.resortclinic.backend.medication.MedicationDtos.DispensedPortion;
import com.resortclinic.backend.medication.MedicationDtos.ReceiveRequest;
import com.resortclinic.backend.support.TestTokens;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestTokens.class)
@Transactional
class MedicationControllerTests {

    @Autowired private MockMvc mockMvc;
    @Autowired private TestTokens tokens;
    @Autowired private MedicationService service;

    private static String month(int monthsFromNow) {
        return YearMonth.now().plusMonths(monthsFromNow).toString();
    }

    private Long receive(String name, String batch, int quantity, String expiry) {
        return service.receive(new ReceiveRequest(name, MedicationType.TABLET, 10, batch, quantity, expiry), null).getId();
    }

    @Test
    void nurseAddsANewMedicineWithTypeAndBatch() throws Exception {
        mockMvc.perform(post("/api/medications").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Loperamide 2mg","type":"Capsule","minQuantity":20,
                                 "batchNumber":"LOP-001","quantity":60,"expiry":"%s"}""".formatted(month(24))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.type").value("Capsule"))
                .andExpect(jsonPath("$.totalQuantity").value(60))
                .andExpect(jsonPath("$.batches[0].batchNumber").value("LOP-001"))
                .andExpect(jsonPath("$.status").value("Valid"));
    }

    @Test
    void doctorCanViewButNotAddStock() throws Exception {
        mockMvc.perform(get("/api/medications").header("Authorization", tokens.doctor()))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/medications").header("Authorization", tokens.doctor())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"X","type":"Tablet","batchNumber":"X-1","quantity":5,"expiry":"2030-01"}"""))
                .andExpect(status().isForbidden());
    }

    @Test
    void receivingAnExistingBatchAddsToItsQuantity() {
        String expiry = month(20);
        Long id = receive("Test Med A", "TA-1", 10, expiry);
        receive("Test Med A", "TA-1", 5, expiry);
        assertThat(service.get(id).totalQuantity()).isEqualTo(15);
        assertThat(service.get(id).getBatches()).hasSize(1);
    }

    @Test
    void dispenseTakesTheEarliestExpiringBatchFirstAndSkipsExpired() {
        Long id = receive("Test Med B", "LATE", 10, month(30));
        receive("Test Med B", "EARLY", 4, month(10));
        receive("Test Med B", "OLD", 50, month(-2));   // already expired – must never be dispensed

        List<DispensedPortion> taken = service.dispense(id, 6, null, null, LocalDate.now());

        assertThat(taken).extracting(DispensedPortion::batchNumber).containsExactly("EARLY", "LATE");
        assertThat(taken).extracting(DispensedPortion::quantity).containsExactly(4, 2);
        Medication m = service.get(id);
        assertThat(m.getBatches()).filteredOn(b -> b.getBatchNumber().equals("OLD"))
                .extracting(MedicationBatch::getQuantity).containsExactly(50);
    }

    @Test
    void dispenseIsRefusedWhenStockIsNotEnough() {
        Long id = receive("Test Med C", "C-1", 3, month(12));
        assertThatThrownBy(() -> service.dispense(id, 4, null, null, LocalDate.now()))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("Not enough");
        assertThat(service.get(id).totalQuantity()).isEqualTo(3);
    }

    @Test
    void stockNeverGoesBelowZeroWhenAdjusting() throws Exception {
        Long id = receive("Test Med D", "D-1", 2, month(12));
        Long batchId = service.get(id).getBatches().get(0).getId();
        mockMvc.perform(post("/api/medications/batches/" + batchId + "/adjust")
                        .header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"quantityChange\":-5,\"reason\":\"broken\"}"))
                .andExpect(status().isConflict());
    }

    @Test
    void availableListHidesExpiredStockAndAlertsShowIt() throws Exception {
        receive("Only Expired Med", "E-1", 30, month(-1));
        mockMvc.perform(get("/api/medications/available").header("Authorization", tokens.doctor()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.name == 'Only Expired Med')]").isEmpty());
        mockMvc.perform(get("/api/medications/alerts").header("Authorization", tokens.nurse()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.name == 'Only Expired Med')].status").value("Expired"));
    }

    @Test
    void statusRulesFollowTheSixMonthWindow() {
        LocalDate today = LocalDate.of(2026, 11, 30);
        assertThat(MedicationDtos.status(LocalDate.of(2026, 10, 31), 50, 10, today)).isEqualTo("Expired");
        assertThat(MedicationDtos.status(LocalDate.of(2027, 4, 30), 50, 10, today)).isEqualTo("Expiring Soon");
        assertThat(MedicationDtos.status(LocalDate.of(2028, 1, 31), 3, 10, today)).isEqualTo("Low Stock");
        assertThat(MedicationDtos.status(LocalDate.of(2028, 1, 31), 50, 10, today)).isEqualTo("Valid");
    }

    @Test
    void everyChangeIsRecordedAsAStockMovement() throws Exception {
        Long id = receive("Test Med E", "M-1", 10, month(12));
        service.dispense(id, 3, null, null, LocalDate.now());
        mockMvc.perform(get("/api/medications/movements").header("Authorization", tokens.nurse()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.medication == 'Test Med E' && @.type == 'DISPENSED')].quantity").value(-3))
                .andExpect(jsonPath("$[?(@.medication == 'Test Med E' && @.type == 'RECEIVED')].quantity").value(10));
    }
}
