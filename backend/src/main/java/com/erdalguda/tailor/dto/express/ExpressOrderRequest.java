package com.erdalguda.tailor.dto.express;

import com.erdalguda.tailor.entity.CurrencyType;
import com.erdalguda.tailor.entity.OrderPaymentStatus;
import com.erdalguda.tailor.entity.ProductType;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import java.math.BigDecimal;
import java.time.LocalDate;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class ExpressOrderRequest {

    @NotNull
    private ProductType productType;

    private LocalDate orderDate;
    private LocalDate expectedDeliveryDate;

    @PositiveOrZero
    private BigDecimal totalAmount;

    private CurrencyType currency;
    private OrderPaymentStatus paymentStatus;
    private String notes;
}
